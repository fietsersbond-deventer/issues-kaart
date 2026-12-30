import type { IssueRecord } from "~~/shared/types/Issue";
import type { Geometry } from "geojson";
import { booleanValid } from "@turf/boolean-valid";
import { prepareIssueDescription } from "~~/server/utils/prepareIssueDescription";
import { linkImagesToIssue } from "~~/server/utils/images";
import { emitEvent } from "~~/server/utils/serverEvents";
import { getDb } from "~~/server/utils/db";
import { withTransaction } from "~~/server/utils/withTransaction";
import { getUserDisplayName } from "~~/server/utils/getUserDisplayName";
import { hasUnknownTags, replaceTagsForIssue } from "~~/server/utils/issueTags";
import { createUniqueIssueSlug } from "~~/server/utils/issueSlugs";
import { requireTagCreation } from "~~/server/utils/requireTagCreation";
import { issueImageUrl } from "~~/server/utils/issueImageUrl";

export default defineEventHandler(async (event) => {
  await requireUserSession(event);

  const {
    title,
    slug,
    description,
    category_id,
    geometry,
    tags,
  }: {
    title: string;
    slug?: string;
    description: string;
    category_id: number;
    geometry: Geometry;
    tags?: unknown;
  } = await readBody(event);

  if (!title || !description || !geometry) {
    throw createError({
      statusCode: 400,
      message: "Title, description and geometry are required",
    });
  }

  if (slug !== undefined && typeof slug !== "string") {
    throw createError({
      statusCode: 400,
      message: "Slug must be a string",
    });
  }

  if (tags !== undefined && !Array.isArray(tags)) {
    throw createError({
      statusCode: 400,
      message: "Tags must be an array",
    });
  }

  // Validate GeoJSON
  try {
    if (!booleanValid(geometry)) {
      throw new Error("Invalid GeoJSON geometry");
    }
  } catch (error) {
    if (error instanceof Error) {
      throw createError({
        statusCode: 400,
        message: `Invalid GeoJSON data: ${error.message}`,
      });
    }
    throw error;
  }

  const db = getDb();
  requireTagCreation(event, db, tags);
  const updatedByUserId = event.context.user?.id ?? null;
  const insertStmt = db.prepare(
    "INSERT INTO issues (title, slug, description, plain_text, image_version, category_id, geometry, updated_by_user_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)",
  );
  const { issueId, imageUrl, normalizedTags, createsTags } = withTransaction(
    db,
    () => {
      const prepared = prepareIssueDescription(db, description);
      const uniqueSlug = createUniqueIssueSlug(db, slug?.trim() || title);
      const { lastInsertRowid } = insertStmt.run(
        title,
        uniqueSlug,
        prepared.description,
        prepared.plain_text,
        prepared.image_version,
        category_id,
        JSON.stringify(geometry),
        updatedByUserId,
      );
      const issueId = Number(lastInsertRowid);
      linkImagesToIssue(db, issueId, prepared.description);
      const imageUrl = issueImageUrl(issueId, prepared.image_version);
      const createsTags = hasUnknownTags(db, tags);
      const normalizedTags = replaceTagsForIssue(db, issueId, tags ?? []);
      return { issueId, imageUrl, normalizedTags, createsTags };
    },
  );

  const selectStmt = db.prepare(
    "SELECT id, slug, title, description, category_id, geometry, created_at, COALESCE(updated_at, created_at) AS updated_at FROM issues WHERE id = ?",
  );
  const row = selectStmt.get(issueId) as
    Omit<IssueRecord, "imageUrl" | "tags"> | undefined;
  if (!row) {
    throw createError({
      statusCode: 500,
      message: "Failed to fetch created issue",
    });
  }

  // Get user info for notification
  const user = event.context.user;
  const createdBy = getUserDisplayName(user);
  const createdByUserId = user?.id || 0;

  // Emit with user info
  if (createsTags) emitEvent("tags:changed");
  const { description: _description, ...summary } = row;
  emitEvent("issue:created", {
    ...summary,
    imageUrl,
    tags: normalizedTags,
    createdBy,
    createdByUserId,
  });
  return { ...row, imageUrl, tags: normalizedTags };
});
