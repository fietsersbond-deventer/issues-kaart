import { getDb } from "~~/server/utils/db";
import { getUserDisplayName } from "~~/server/utils/getUserDisplayName";
import { hasAdminRights } from "~~/shared/utils/roles";
import { getCommentById, deleteComment } from "~~/server/utils/comments";
import { emitEvent } from "~~/server/utils/serverEvents";

export default defineEventHandler(async (event) => {
  await requireUserSession(event);

  const id = Number(getRouterParam(event, "id"));
  if (isNaN(id)) {
    throw createError({
      statusCode: 400,
      message: "Invalid comment ID",
    });
  }

  const db = getDb();
  const existing = getCommentById(db, id, { raw: true });

  if (!existing) {
    throw createError({
      statusCode: 404,
      message: `Comment with ID ${id} not found`,
    });
  }

  const user = event.context.user;
  const isAuthor = user && existing.author_id === user.id;
  const isAdmin = user && hasAdminRights(user.role);

  if (!isAuthor && !isAdmin) {
    throw createError({
      statusCode: 403,
      message: "Forbidden",
    });
  }

  const query = getQuery(event);
  const isHard = query.hard === "true" && isAdmin;

  deleteComment(db, id, { soft: !isHard });

  const deletedBy = getUserDisplayName(user);
  const deletedByUserId = user?.id ?? 0;

  emitEvent("comment:deleted", {
    id,
    issue_id: existing.issue_id,
    deletedBy,
    deletedByUserId,
    soft: !isHard,
  });

  return { id, deleted: true, soft: !isHard };
});
