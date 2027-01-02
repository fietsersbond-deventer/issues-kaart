import { getDb } from "~~/server/utils/db";
import { requireIssueId } from "~~/server/utils/requireIssueId";
import { getIssueImageUrl } from "~~/server/utils/issueImageUrl";
import { getTagsForIssueId } from "~~/server/utils/issueTags";

type IssueRow = {
  id: number;
  title: string;
  description: string;
  category_id: number;
  geometry: string;
  created_at: string;
  updated_at: string;
  slug: string;
};

export default defineEventHandler(async (event) => {
  const db = getDb();
  const issueId = requireIssueId(event, db);
  const row = db
    .prepare(
      `SELECT i.id, i.slug, i.title, i.description, i.category_id,
     i.geometry, i.created_at,
     COALESCE(i.updated_at, i.created_at) AS updated_at
     FROM issues i 
     WHERE i.id = ?`,
    )
    .get(issueId) as IssueRow | undefined;
  if (!row) {
    throw createError({
      statusCode: 404,
      message: `Issue with ID ${issueId} not found`,
    });
  }

  // Check if there's an image in the description
  const description =
    typeof row.description === "string" ? row.description : null;
  const imageUrl = getIssueImageUrl(row.id, description);
  const tags = getTagsForIssueId(db, row.id, {
    includeInternalTags: Boolean(event.context.user),
  });

  return {
    ...row,
    geometry:
      typeof row.geometry === "string" ? JSON.parse(row.geometry) : null,
    imageUrl,
    tags,
  };
});
