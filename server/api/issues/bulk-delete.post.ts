import { getDb } from "~~/server/utils/db";
import { getEmitter } from "~~/server/utils/getEmitter";

/**
 * Deletes several issues at once, e.g. a selection in the list. Unknown ids are
 * skipped. Sends one notification for the whole batch instead of one per issue.
 */
export default defineEventHandler(async (event) => {
  requireUserSession(event);

  const body = await readBody<{ ids?: unknown }>(event);
  const ids = Array.isArray(body?.ids) ? body.ids : null;
  if (
    !ids ||
    ids.length === 0 ||
    !ids.every((id) => Number.isInteger(id) && (id as number) > 0)
  ) {
    throw createError({
      statusCode: 400,
      message: "ids must be a non-empty array of issue ids",
    });
  }

  const db = getDb();
  const deleteIssue = db.prepare("DELETE FROM issues WHERE id = ?");
  const deletedIds: number[] = [];
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const id of new Set(ids as number[])) {
      if (deleteIssue.run(id).changes > 0) deletedIds.push(id);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  if (deletedIds.length > 0) {
    const user = event.context.user;
    getEmitter().emit("issues:deleted", {
      ids: deletedIds,
      deletedBy: user?.name || user?.username || "Onbekend",
      deletedByUserId: user?.id || 0,
    });
  }
  return { ids: deletedIds };
});
