import type { TagRow } from "~~/shared/types/TagRow";
import { getDb } from "~~/server/utils/db";
import { normalizeTag, internalTagsCondition } from "~~/server/utils/issueTags";
import { toTagType } from "~~/server/utils/typeConversions";

export default defineEventHandler((event) => {
  const search = normalizeTag(getQuery(event).q) ?? "";
  const rows = getDb()
    .prepare(
      `SELECT t.id, t.tag, t.label, t.description, t.icon, t.internal
       FROM tags t
       WHERE t.tag LIKE ? ${internalTagsCondition(Boolean(event.context.user))}
       ORDER BY t.tag ASC`,
    )
    .all(`%${search}%`) as unknown as TagRow[];

  return rows.map(toTagType);
});
