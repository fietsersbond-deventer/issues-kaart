import { getDb } from "~~/server/utils/db";
import { withTransaction } from "~~/server/utils/withTransaction";
import { getUserDisplayName } from "~~/server/utils/getUserDisplayName";
import { emitEvent } from "~~/server/utils/serverEvents";

/**
 * Deletes several issues at once, e.g. a selection in the list. Unknown ids are
 * skipped. Sends one notification for the whole batch instead of one per issue.
 */
export default defineEventHandler(async (event) => {
  await requireUserSession(event);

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
  withTransaction(db, () => {
    for (const id of new Set(ids as number[])) {
      if (deleteIssue.run(id).changes > 0) deletedIds.push(id);
    }
  });

  if (deletedIds.length > 0) {
    const user = event.context.user;
    emitEvent("issues:deleted", {
      ids: deletedIds,
      deletedBy: getUserDisplayName(user),
      deletedByUserId: user?.id || 0,
    });
  }
  return { ids: deletedIds };
});
