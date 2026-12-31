import { requireSectionAccess } from "~~/server/utils/requireSectionAccess";
import type {
  CategoryMappings,
  ImportResult,
  ImportSettings,
} from "~~/shared/types/GeojsonImport";
import {
  buildImportIssues,
  findRemoteImageUrls,
  listCategoryValues,
  listImportFields,
  parseFeatureCollection,
} from "~~/shared/utils/geojsonImport";
import { prepareIssueDescription } from "~~/server/utils/prepareIssueDescription";
import { linkImagesToIssue } from "~~/server/utils/images";
import { getDb } from "~~/server/utils/db";
import { withTransaction } from "~~/server/utils/withTransaction";
import { getUserDisplayName } from "~~/server/utils/getUserDisplayName";
import { emitEvent } from "~~/server/utils/serverEvents";
import { createUniqueIssueSlug } from "~~/server/utils/issueSlugs";
import {
  createImportTag,
  normalizeTag,
  replaceTagsForIssue,
} from "~~/server/utils/issueTags";
import {
  findImportImageIds,
  importImageExists,
  removeImportImages,
  resolveImportImages,
} from "~~/server/utils/importImages";
import { MAX_TAGS_PER_ISSUE } from "~~/shared/utils/maxTagsPerIssue";
import { toCategoryColor } from "~~/shared/utils/categoryColors";

const countImages = (html: string) => html.match(/<img\b/gi)?.length ?? 0;

/**
 * Validated, normalized tags per value of the tag field. One tag per issue is
 * reserved for the import tag.
 */
function validateTagMappings(
  value: unknown,
  values: Set<string>,
): Map<string, string[]> {
  const tagsByValue = new Map<string, string[]>();
  if (value === undefined || value === null) return tagsByValue;
  if (typeof value !== "object" || Array.isArray(value)) {
    badRequest("Ongeldige tagkoppeling");
  }
  for (const [fieldValue, tags] of Object.entries(value)) {
    if (!values.has(fieldValue)) {
      badRequest(`Waarde "${fieldValue}" komt niet voor in het tagveld`);
    }
    if (!Array.isArray(tags)) badRequest(`Ongeldige tags voor "${fieldValue}"`);
    const normalized = [
      ...new Set(
        tags.map((tag) => {
          const slug = normalizeTag(tag);
          if (!slug) badRequest(`Ongeldige tag "${String(tag)}"`);
          return slug;
        }),
      ),
    ];
    if (normalized.length > MAX_TAGS_PER_ISSUE - 1) {
      badRequest(
        `"${fieldValue}" heeft meer dan ${MAX_TAGS_PER_ISSUE - 1} tags`,
      );
    }
    if (normalized.length) tagsByValue.set(fieldValue, normalized);
  }
  return tagsByValue;
}

function badRequest(message: string): never {
  throw createError({ statusCode: 400, message });
}

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

function validateSettings(value: unknown, fields: Set<string>): ImportSettings {
  const settings = value as Partial<ImportSettings> | null;
  if (!settings || !isText(settings.title)) {
    badRequest("Standaardtitel is verplicht");
  }
  if (
    settings.description !== undefined &&
    settings.description !== null &&
    typeof settings.description !== "string"
  ) {
    badRequest("Standaardbeschrijving moet tekst zijn");
  }
  for (const key of [
    "titleField",
    "categoryField",
    "tagField",
    "htmlField",
  ] as const) {
    const field = settings[key];
    // A cleared select sends null; treat it as "no field".
    if (field === null) settings[key] = undefined;
    else if (
      field !== undefined &&
      !(typeof field === "string" && fields.has(field))
    ) {
      badRequest(`Gegevensveld "${String(field)}" bestaat niet in het bestand`);
    }
  }
  if (
    !Array.isArray(settings.fields) ||
    settings.fields.some(
      (field) => typeof field !== "string" || !fields.has(field),
    )
  ) {
    badRequest("Kies alleen gegevensvelden die in het bestand voorkomen");
  }
  return settings as ImportSettings;
}

export default defineEventHandler(async (event): Promise<ImportResult> => {
  requireSectionAccess(event, "import");
  const body = await readBody<{
    geojson?: unknown;
    settings?: unknown;
    mappings?: unknown;
    tagMappings?: unknown;
    fileName?: unknown;
  }>(event);

  let collection;
  try {
    collection = parseFeatureCollection(body?.geojson);
  } catch (error) {
    badRequest(error instanceof Error ? error.message : "Ongeldige GeoJSON");
  }
  const fields = new Set(listImportFields(collection).map(({ name }) => name));
  const settings = validateSettings(body.settings, fields);

  const mappings = body.mappings as CategoryMappings | null | undefined;
  if (!mappings || typeof mappings !== "object" || Array.isArray(mappings)) {
    badRequest("Koppel minstens één waarde aan een categorie");
  }
  const values = new Set(
    listCategoryValues(collection, settings.categoryField).map(
      ({ value }) => value,
    ),
  );
  const entries = Object.entries(mappings);
  if (!entries.length)
    badRequest("Koppel minstens één waarde aan een categorie");

  const db = getDb();
  const categoryExists = db.prepare("SELECT 1 FROM categories WHERE id = ?");
  const categoryNamed = db.prepare(
    "SELECT 1 FROM categories WHERE lower(name) = lower(?)",
  );
  const newNames = new Set<string>();
  for (const [value, target] of entries) {
    if (!values.has(value))
      badRequest(`Waarde "${value}" komt niet voor in het bestand`);
    if (target && "category_id" in target) {
      if (
        !Number.isInteger(target.category_id) ||
        !categoryExists.get(target.category_id)
      ) {
        badRequest(`Categorie voor "${value}" bestaat niet`);
      }
    } else if (target && "name" in target) {
      const name = isText(target.name) ? target.name.trim() : "";
      const color = toCategoryColor(target.color);
      if (!name || !color) {
        badRequest(
          `Nieuwe categorie voor "${value}" heeft een naam en een toegestane kleur nodig`,
        );
      }
      target.color = color;
      if (categoryNamed.get(name)) {
        badRequest(
          `Categorie "${name}" bestaat al; kies de bestaande categorie`,
        );
      }
      newNames.add(name.toLowerCase());
    } else {
      badRequest(`Ongeldige categorie voor "${value}"`);
    }
  }

  const tagsByValue = validateTagMappings(
    body.tagMappings,
    settings.tagField
      ? new Set(
          listCategoryValues(collection, settings.tagField).map(
            ({ value }) => value,
          ),
        )
      : new Set(),
  );
  const existingTags = new Set(
    (db.prepare("SELECT tag FROM tags").all() as { tag: string }[]).map(
      ({ tag }) => tag,
    ),
  );
  const newTags = new Set(
    [...tagsByValue.values()].flat().filter((tag) => !existingTags.has(tag)),
  );

  let issues;
  try {
    issues = buildImportIssues(collection, settings, mappings);
  } catch (error) {
    badRequest(error instanceof Error ? error.message : "Ongeldige geometrie");
  }
  if (!issues.length) badRequest("Er zijn geen objecten om te importeren");

  const imageIds = new Set<string>();
  for (const issue of issues) {
    // Remote images would break once the source map is deleted.
    if (findRemoteImageUrls(issue.description).length) {
      badRequest(
        `"${issue.title}" bevat nog afbeeldingen die niet zijn gedownload`,
      );
    }
    for (const id of findImportImageIds(issue.description)) {
      if (!importImageExists(id)) {
        badRequest(
          "Een of meer afbeeldingen zijn verlopen; ga terug en verwerk ze opnieuw",
        );
      }
      imageIds.add(id);
    }
  }

  const user = event.context.user;
  const fileName =
    typeof body.fileName === "string" && body.fileName.trim()
      ? body.fileName.trim().slice(0, 100)
      : "bestand";
  const importedAt = new Date();
  const when = importedAt.toLocaleString("nl-NL", {
    timeZone: "Europe/Amsterdam",
    dateStyle: "short",
    timeStyle: "short",
  });
  const insertCategory = db.prepare(
    "INSERT INTO categories (name, color) VALUES (?, ?)",
  );
  const insertIssue = db.prepare(
    "INSERT INTO issues (title, slug, description, plain_text, image_version, category_id, geometry, updated_by_user_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)",
  );
  const report = { issuesWithImage: 0, images: 0, removedImages: 0 };
  const tag = withTransaction(db, () => {
    // Every import gets its own tag, so its issues can be found afterwards.
    const importTag = createImportTag(
      db,
      {
        label: `Import ${fileName} (${when})`,
        description: `Onderwerpen geïmporteerd uit ${fileName} door ${getUserDisplayName(user)} op ${when}.`,
      },
      importedAt,
    );
    const categoryIds = new Map<string, number>();
    const createdCategories = new Map<string, number>();
    for (const [value, target] of entries) {
      if ("category_id" in target) {
        categoryIds.set(value, target.category_id);
        continue;
      }
      // Several values may share one new category name.
      const key = target.name.trim().toLowerCase();
      let id = createdCategories.get(key);
      if (id === undefined) {
        id = Number(
          insertCategory.run(target.name.trim(), target.color).lastInsertRowid,
        );
        createdCategories.set(key, id);
      }
      categoryIds.set(value, id);
    }
    for (const issue of issues) {
      // Images are added one issue at a time to keep memory use low.
      const resolved = resolveImportImages(issue.description);
      const prepared = prepareIssueDescription(db, resolved);
      // Counted for the report shown after the import.
      const imagesAfter = countImages(prepared.description);
      report.images += imagesAfter;
      if (imagesAfter > 0) report.issuesWithImage++;
      report.removedImages += countImages(resolved) - imagesAfter;
      const { lastInsertRowid } = insertIssue.run(
        issue.title,
        createUniqueIssueSlug(db, issue.title),
        prepared.description,
        prepared.plain_text,
        prepared.image_version,
        categoryIds.get(issue.categoryValue)!,
        JSON.stringify(issue.geometry),
        user?.id ?? null,
      );
      linkImagesToIssue(db, Number(lastInsertRowid), prepared.description);
      // The import tag first, so the per-issue tag limit never drops it.
      replaceTagsForIssue(db, Number(lastInsertRowid), [
        importTag.tag,
        ...(tagsByValue.get(issue.tagValue) ?? []),
      ]);
    }
    return importTag.tag;
  });
  console.log(
    `[import] ${issues.length} issues saved with tag ${tag}: ${report.issuesWithImage} with ${report.images} image(s), ${report.removedImages} removed by the sanitizer`,
  );
  await removeImportImages(imageIds);

  // One notification for the whole import instead of one per issue.
  emitEvent("issues:imported", {
    count: issues.length,
    createdBy: getUserDisplayName(user),
    createdByUserId: user?.id || 0,
  });
  return {
    issues: issues.length,
    categories: newNames.size,
    tag,
    ...report,
    newTags: newTags.size,
  };
});
