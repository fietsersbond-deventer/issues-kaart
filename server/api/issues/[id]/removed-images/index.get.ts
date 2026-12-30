import { getDb } from "~~/server/utils/db";
import { getRemovedImages } from "~~/server/utils/images";
import { requireIssueId } from "~~/server/utils/requireIssueId";

/** De hashes van de foto's die uit dit onderwerp zijn gehaald. */
export default defineEventHandler(async (event) => {
  await requireUserSession(event);

  const db = getDb();
  return getRemovedImages(db, requireIssueId(event, db));
});
