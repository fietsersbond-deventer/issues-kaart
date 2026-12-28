import { emitEvent } from "~~/server/utils/serverEvents";
import { getDb } from "~~/server/utils/db";
import { requireIssueId } from "~~/server/utils/requireIssueId";
import { getUserDisplayName } from "~~/server/utils/getUserDisplayName";

export default defineEventHandler(async (event) => {
  await requireUserSession(event);

  const db = getDb();
  const issueId = requireIssueId(event, db);

  // Get the issue title before deletion
  const issue = db
    .prepare("SELECT title FROM issues WHERE id = ?")
    .get(issueId) as { title: string } | undefined;
  if (!issue) {
    throw createError({
      statusCode: 404,
      message: `Issue with ID ${issueId} not found`,
    });
  }

  const result = db.prepare("DELETE FROM issues WHERE id = ?").run(issueId);
  if (result.changes === 0) {
    throw createError({
      statusCode: 404,
      message: `Issue with ID ${issueId} not found`,
    });
  }

  // Emit with user info
  const user = event.context.user;
  const deletedBy = getUserDisplayName(user);
  const deletedByUserId = user?.id || 0;
  emitEvent("issue:deleted", {
    id: issueId,
    title: issue.title,
    deletedBy,
    deletedByUserId,
  });
  return { id: String(issueId) };
});
