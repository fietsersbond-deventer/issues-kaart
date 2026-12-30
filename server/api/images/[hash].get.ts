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
  // private: bij het antwoord kan een sessiecookie zitten, en die mag niet in
  // een gedeelde cache komen.
  setResponseHeader(
    event,
    "Cache-Control",
    image.isStreetView
      ? "private, max-age=86400"
      : "private, max-age=31536000, immutable",
  );
  return image.data;
});
