import { requireSectionAccess } from "~~/server/utils/requireSectionAccess";
import { emitEvent } from "~~/server/utils/serverEvents";
import { getDb } from "~~/server/utils/db";
import { normalizeTag, setTagMetadata } from "~~/server/utils/issueTags";
import { sanitizeDescriptionHtml } from "~~/shared/utils/sanitizeDescriptionOptions";
import { toTagType } from "~~/server/utils/typeConversions";

export default defineEventHandler(async (event) => {
  requireSectionAccess(event, "tags");

  const body = await readBody<{
    tag?: string;
    label?: string | null;
    description?: string | null;
    icon?: string | null;
    internal?: boolean;
  }>(event);

  const normalizedTag = normalizeTag(body.tag);
  if (!normalizedTag) {
    throw createError({ statusCode: 400, message: "Tag is required" });
  }

  const db = getDb();
  if (db.prepare("SELECT 1 FROM tags WHERE tag = ?").get(normalizedTag)) {
    throw createError({ statusCode: 409, message: "Tag slug already exists" });
  }

  const tag = setTagMetadata(db, normalizedTag, {
    label:
      body.label === undefined ? normalizedTag : body.label?.trim() || null,
    description: body.description?.trim()
      ? sanitizeDescriptionHtml(body.description.trim())
      : null,
    icon: body.icon ?? null,
    internal: body.internal === true,
  });

  const row = db
    .prepare(
      "SELECT id, tag, label, description, icon, internal FROM tags WHERE tag = ?",
    )
    .get(tag) as
    | {
        id: number;
        tag: string;
        label: string | null;
        description: string | null;
        icon: string | null;
        internal: number;
      }
    | undefined;

  if (!row) {
    throw createError({
      statusCode: 500,
      message: "Failed to create tag metadata",
    });
  }

  emitEvent("tags:changed");
  return toTagType({
    id: row.id,
    tag: row.tag,
    label: row.label ?? row.tag,
    description: row.description ?? null,
    icon: row.icon ?? null,
    internal: row.internal,
  });
});
