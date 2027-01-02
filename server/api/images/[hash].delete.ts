import { getDb } from "~~/server/utils/db";
import { deleteUnusedImage } from "~~/server/utils/images";

/** Verwijdert een foto meteen, tenzij die nog in een tekst staat. */
export default defineEventHandler(async (event) => {
  await requireUserSession(event);

  const hash = getRouterParam(event, "hash") ?? "";
  return { deleted: deleteUnusedImage(getDb(), hash) };
});
