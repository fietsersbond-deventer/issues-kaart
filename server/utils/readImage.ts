import type { DatabaseSync } from "node:sqlite";
import { addGoogleAttribution } from "./googleAttribution";

/**
 * De foto met "© Google", als base64: zo past hij in de cache. Een andere
 * vermelding heeft een nieuw versienummer in `name` nodig, en in de ETag van
 * /api/issues/[id]/image.
 */
const getAttributedImage = defineCachedFunction(
  async (_hash: string, data: Uint8Array) =>
    (await addGoogleAttribution(data)).toString("base64"),
  {
    name: "google-attribution-v1",
    getKey: (hash: string) => hash,
    maxAge: 7 * 24 * 60 * 60,
  },
);

/**
 * Een opgeslagen foto zoals bezoekers hem mogen zien: een Street View-foto
 * krijgt altijd "© Google". Lukt dat niet, dan volgt een fout.
 */
export async function readImage(db: DatabaseSync, hash: string) {
  const image = db
    .prepare("SELECT mime_type, data, source FROM images WHERE hash = ?")
    .get(hash) as
    | { mime_type: string; data: Uint8Array; source: "streetview" | null }
    | undefined;
  if (!image) return null;

  if (image.source === "streetview") {
    const base64 = await getAttributedImage(hash, image.data);
    return {
      mimeType: "image/jpeg",
      data: Buffer.from(base64, "base64"),
      isStreetView: true,
    };
  }
  return {
    mimeType: image.mime_type,
    data: Buffer.from(image.data),
    isStreetView: false,
  };
}
