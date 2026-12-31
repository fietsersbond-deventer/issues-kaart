import type { DatabaseSync } from "node:sqlite";
import { getDb } from "~~/server/utils/db";
import { withTransaction } from "~~/server/utils/withTransaction";
import { getUserDisplayName } from "~~/server/utils/getUserDisplayName";
import { emitEvent } from "~~/server/utils/serverEvents";
import { requireIssueIds } from "~~/server/utils/requireIssueIds";
import { requireTagCreation } from "~~/server/utils/requireTagCreation";
import { MAX_TAGS_PER_ISSUE } from "~~/shared/utils/maxTagsPerIssue";
import {
  getTagsForIssueId,
  hasUnknownTags,
  normalizeTag,
  replaceTagsForIssue,
} from "~~/server/utils/issueTags";

type BulkUpdate = {
  ids?: unknown;
  category_id?: number;
  addTags?: unknown;
  removeTags?: unknown;
};

/**
 * Geeft meerdere onderwerpen tegelijk een categorie, of voegt er tags aan toe
 * en haalt tags weg. Alles lukt of er verandert niets. Onbekende id's worden
 * overgeslagen. Stuurt één melding voor alle onderwerpen samen.
 */
export default defineEventHandler(async (event) => {
  await requireUserSession(event);

  const body = await readBody<BulkUpdate>(event);
  const requestedIds = requireIssueIds(body);
  const categoryId = body.category_id;
  const addTags = readTags(body.addTags);
  const removeTags = readTags(body.removeTags);
  if (
    categoryId === undefined &&
    addTags.length === 0 &&
    removeTags.length === 0
  ) {
    throw createError({ statusCode: 400, message: "Nothing to update" });
  }

  const db = getDb();
  if (categoryId !== undefined) requireCategory(db, categoryId);
  requireTagCreation(event, db, addTags);

  const user = event.context.user;
  const createsTags = hasUnknownTags(db, addTags);
  const ids = withTransaction(db, () =>
    updateIssues(db, requestedIds, {
      categoryId,
      addTags,
      removeTags,
      userId: user?.id ?? null,
    }),
  );

  if (ids.length === 0) return { ids };
  if (createsTags) emitEvent("tags:changed");
  emitEvent("issues:modified", {
    ids,
    modifiedBy: getUserDisplayName(user),
    modifiedByUserId: user?.id || 0,
  });
  return { ids };
});

/**
 * Wijzigt de onderwerpen die bestaan en geeft hun id's terug. Krijgt een
 * onderwerp te veel tags, dan volgt een 422; de transactie draait alles terug.
 */
function updateIssues(
  db: DatabaseSync,
  requestedIds: number[],
  changes: {
    categoryId: number | undefined;
    addTags: string[];
    removeTags: string[];
    userId: number | null;
  },
): number[] {
  const { categoryId, addTags, removeTags, userId } = changes;
  const touchIssue = db.prepare(
    "UPDATE issues SET updated_by_user_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
  );
  const setCategory = db.prepare(
    "UPDATE issues SET category_id = ? WHERE id = ?",
  );

  const ids = requestedIds.filter(
    (id) => touchIssue.run(userId, id).changes > 0,
  );
  let issuesWithTooManyTags = 0;
  for (const id of ids) {
    if (categoryId !== undefined) setCategory.run(categoryId, id);
    const keptTags = getTagsForIssueId(db, id).filter(
      (tag) => !removeTags.includes(tag),
    );
    const tags = [...new Set([...keptTags, ...addTags])];
    if (tags.length > MAX_TAGS_PER_ISSUE) issuesWithTooManyTags++;
    else replaceTagsForIssue(db, id, tags);
  }
  if (issuesWithTooManyTags > 0) {
    throw createError({
      statusCode: 422,
      message: `Niets gewijzigd: ${issuesWithTooManyTags} van de ${ids.length} zouden meer dan ${MAX_TAGS_PER_ISSUE} tags krijgen`,
    });
  }
  return ids;
}

function readTags(tags: unknown): string[] {
  if (tags === undefined) return [];
  if (!Array.isArray(tags)) {
    throw createError({ statusCode: 400, message: "Tags must be an array" });
  }
  return tags.map(normalizeTag).filter((tag) => tag !== null);
}

function requireCategory(db: DatabaseSync, categoryId: number) {
  const exists =
    Number.isInteger(categoryId) &&
    db.prepare("SELECT 1 FROM categories WHERE id = ?").get(categoryId);
  if (!exists) {
    throw createError({ statusCode: 400, message: "Unknown category" });
  }
}
