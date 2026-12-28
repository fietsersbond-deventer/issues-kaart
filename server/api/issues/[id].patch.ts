import type { IssueRecord } from "~~/shared/types/Issue";
import type { Geometry } from "geojson";
import { booleanValid } from "@turf/boolean-valid";
import { sanitizeHtml } from "~~/server/utils/sanitizeHtml";
import { emitEvent } from "~~/server/utils/serverEvents";
import { getDb } from "~~/server/utils/db";
import { withTransaction } from "~~/server/utils/withTransaction";
import { requireIssueId } from "~~/server/utils/requireIssueId";
import { getUserDisplayName } from "~~/server/utils/getUserDisplayName";
import {
  getTagsForIssueId,
  hasUnknownTags,
  replaceTagsForIssue,
} from "~~/server/utils/issueTags";
import { createUniqueIssueSlug } from "~~/server/utils/issueSlugs";
import { requireTagCreation } from "~~/server/utils/requireTagCreation";
import {
  getImageVersion,
  getIssueImageUrl,
} from "~~/server/utils/extractImageUrl";

export default defineEventHandler(async (event) => {
  await requireUserSession(event);
  const db = getDb();
  const issueId = requireIssueId(event, db);

  const updates: Partial<{
    title: string;
    slug: unknown;
    description: string;
    legend_id: number | null;
    geometry: Geometry;
    tags: unknown[];
  }> = await readBody(event);

  // Check if any valid fields are being updated
  if (Object.keys(updates).length === 0) {
    throw createError({
      statusCode: 400,
      message: "No valid fields to update",
    });
  }

  if (updates.tags !== undefined && !Array.isArray(updates.tags)) {
    throw createError({
      statusCode: 400,
      message: "Tags must be an array",
    });
  }

  const requestedSlug = updates.slug;
  if (requestedSlug !== undefined && typeof requestedSlug !== "string") {
    throw createError({
      statusCode: 400,
      message: "Slug must be a string",
    });
  }

  // Sanitize HTML content if description is being updated
  if (updates.description !== undefined) {
    updates.description = sanitizeHtml(updates.description);
  }

  // Validate GeoJSON if it's being updated
  if (updates.geometry) {
    try {
      if (!booleanValid(updates.geometry)) {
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
  }

  // Build the SQL update statement dynamically based on provided fields
  const updateFields: string[] = [];
  const values: (string | number | null)[] = [];

  if (updates.title !== undefined) {
    updateFields.push(`title = ?`);
    values.push(updates.title);
  }
  if (requestedSlug !== undefined) {
    updateFields.push(`slug = ?`);
    values.push("");
  }
  if (updates.description !== undefined) {
    updateFields.push(`description = ?`);
    values.push(updates.description);
    updateFields.push(`plain_text = ?`);
    values.push(getPlainText(updates.description));
    updateFields.push(`image_version = ?`);
    values.push(getImageVersion(updates.description));
  }
  if (updates.legend_id !== undefined) {
    updateFields.push(`legend_id = ?`);
    values.push(updates.legend_id);
  }

  if (updates.geometry !== undefined) {
    updateFields.push(`geometry = ?`);
    values.push(JSON.stringify(updates.geometry));
  }

  updateFields.push("updated_by_user_id = ?");
  values.push(event.context.user?.id ?? null);
  updateFields.push("updated_at = CURRENT_TIMESTAMP");

  // Add the ID as the last parameter
  values.push(issueId);

  requireTagCreation(event, db, updates.tags);
  const { changes, normalizedTags, createsTags } = withTransaction(db, () => {
    if (requestedSlug !== undefined) {
      const slugIndex = updateFields.indexOf("slug = ?");
      const currentTitle =
        updates.title ??
        (
          db.prepare("SELECT title FROM issues WHERE id = ?").get(issueId) as
            { title: string } | undefined
        )?.title ??
        "";
      values[slugIndex] = createUniqueIssueSlug(
        db,
        requestedSlug.trim() || currentTitle,
        issueId,
      );
    }

    let result;
    if (updateFields.length > 0) {
      const updateStmt = db.prepare(
        `UPDATE issues SET ${updateFields.join(", ")} WHERE id = ?`,
      );
      result = updateStmt.run(...values);
    } else {
      const issueExists = db
        .prepare("SELECT id FROM issues WHERE id = ?")
        .get(issueId);
      result = { changes: issueExists ? 1 : 0 };
    }

    const { changes } = result;
    if (updates.tags === undefined || changes === 0) {
      return { changes, normalizedTags: null, createsTags: false };
    }
    const createsTags = hasUnknownTags(db, updates.tags);
    const normalizedTags = replaceTagsForIssue(db, issueId, updates.tags);
    return { changes, normalizedTags, createsTags };
  });

  if (
    changes === 0 &&
    !db.prepare("SELECT id FROM issues WHERE id = ?").get(issueId)
  ) {
    throw createError({
      statusCode: 404,
      message: `Issue with ID ${issueId} not found or not updated`,
    });
  }
  const selectStmt = db.prepare(
    "SELECT id, slug, title, description, legend_id, geometry, created_at, COALESCE(updated_at, created_at) AS updated_at FROM issues WHERE id = ?",
  );
  const row = selectStmt.get(issueId) as
    Omit<IssueRecord, "imageUrl" | "tags"> | undefined;
  if (!row) {
    throw createError({
      statusCode: 404,
      message: `Issue with ID ${issueId} not found after update`,
    });
  }
  const currentTags = normalizedTags ?? getTagsForIssueId(db, String(issueId));
  const imageUrl = getIssueImageUrl(
    issueId,
    typeof row.description === "string" ? row.description : null,
  );

  // Get user info for notification
  const user = event.context.user;
  const modifiedBy = getUserDisplayName(user);
  const modifiedByUserId = user?.id || 0;

  // Emit with user info
  if (createsTags) emitEvent("tags:changed");
  emitEvent("issue:modified", {
    ...row,
    imageUrl,
    tags: currentTags,
    modifiedBy,
    modifiedByUserId,
  });
  return { ...row, imageUrl, tags: currentTags };
});
