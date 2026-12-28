import { getDb } from "~~/server/utils/db";
import { requireIssueId } from "~~/server/utils/requireIssueId";

export default defineEventHandler(async (event) => {
  await requireUserSession(event);

  const db = getDb();
  const issueId = requireIssueId(event, db);

  const row = db
    .prepare(
      `SELECT COALESCE(NULLIF(users.name, ''), users.username) AS updated_by_name,
        issues.updated_at
       FROM issues
       LEFT JOIN users ON users.id = issues.updated_by_user_id
       WHERE issues.id = ?`,
    )
    .get(issueId) as
    | {
        updated_by_name: string | null;
        updated_at: string | null;
      }
    | undefined;

  if (!row) {
    throw createError({
      statusCode: 404,
      message: `Issue with ID ${issueId} not found`,
    });
  }

  return row;
});
