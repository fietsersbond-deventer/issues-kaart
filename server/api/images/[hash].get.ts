import { getDb } from "~~/server/utils/db";
import { readImage } from "~~/server/utils/readImage";

/** Serveert een foto uit een onderwerp of opmerking. */
export default defineEventHandler(async (event) => {
  const image = await readImage(getDb(), getRouterParam(event, "hash") ?? "");
  if (!image) {
    throw createError({ statusCode: 404, message: "Foto niet gevonden" });
  }

  setResponseHeader(event, "Content-Type", image.mimeType);
  // Het adres is de hash van de opgeslagen foto, dus die verandert nooit. De
  // vermelding in een Street View-foto kan wel veranderen.
  setResponseHeader(
    event,
    "Cache-Control",
    image.isStreetView
      ? "public, max-age=86400"
      : "public, max-age=31536000, immutable",
  );
  return image.data;
});
