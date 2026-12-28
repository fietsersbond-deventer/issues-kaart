import { getDb } from "~~/server/utils/db";
import { getUserDisplayName } from "~~/server/utils/getUserDisplayName";
import { hasAdminRights } from "~~/shared/utils/roles";
import { getCommentById, updateComment } from "~~/server/utils/comments";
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

  if (existing.deleted_at) {
    throw createError({
      statusCode: 400,
      message: "Cannot edit a deleted comment",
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

  const body = await readBody<{ body: string }>(event);
  const updated = updateComment(db, id, { body: body?.body });

  const modifiedBy = getUserDisplayName(user);
  const modifiedByUserId = user?.id ?? 0;

  emitEvent("comment:modified", {
    ...updated,
    modifiedBy,
    modifiedByUserId,
  });

  return updated;
});
