import { getDb } from "~~/server/utils/db";
import { deleteRemovedImage } from "~~/server/utils/images";
import { requireIssueId } from "~~/server/utils/requireIssueId";

/** Verwijdert een foto die uit dit onderwerp is gehaald definitief. */
export default defineEventHandler(async (event) => {
  await requireUserSession(event);

  const db = getDb();
  const issueId = requireIssueId(event, db);
  const hash = getRouterParam(event, "hash") ?? "";
  if (!deleteRemovedImage(db, issueId, hash)) {
    throw createError({
      statusCode: 404,
      message: "Foto staat niet bij de verwijderde foto's van dit onderwerp",
    });
  }
  return { hash };
});
