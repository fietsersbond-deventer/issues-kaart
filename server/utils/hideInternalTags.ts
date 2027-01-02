import { getDb } from "~~/server/utils/db";

/** The issue as visitors may see it: without its internal tags. */
export function hideInternalTags<T extends { tags: string[] }>(issue: T): T {
  const findInternalTag = getDb().prepare(
    "SELECT 1 FROM tags WHERE tag = ? AND internal = 1",
  );
  return {
    ...issue,
    tags: issue.tags.filter((tag) => !findInternalTag.get(tag)),
  };
}
