import { createHash } from "node:crypto";
import sharp from "sharp";
import { getDb } from "~~/server/utils/db";
import { ATTRIBUTION_VERSION } from "~~/server/utils/googleAttribution";
import { readImage } from "~~/server/utils/readImage";
import { imageCacheKey } from "~~/server/utils/imageCacheKey";
import {
  IMAGE_VARIANTS,
  parseImageVariant,
} from "~~/shared/utils/imageVariants";

const qualities = [85, 75, 65, 55, 45, 35, 25, 15, 5, 1];

/**
 * Serveert de afbeelding van een onderwerp.
 * Zonder queryparameters wordt het origineel teruggegeven. Met de parameters
 * van een vast formaat (IMAGE_VARIANTS: thumbnail, og-image) wordt een kleinere
 * JPEG gemaakt, die per formaat in de Nitro-cache terechtkomt. Andere
 * parameters geven 400.
 */
export default defineCachedEventHandler(
  async (event) => {
    const id = getRouterParam(event, "id");

    if (!id) {
      throw createError({
        statusCode: 400,
        message: "Issue ID is required",
      });
    }

    const variantName = parseImageVariant(getQuery(event));
    if (!variantName) {
      throw createError({
        statusCode: 400,
        message: "Onbekend afbeeldingsformaat",
      });
    }

    const db = getDb();
    const issue = db
      .prepare("SELECT image_version FROM issues WHERE id = ?")
      .get(id) as { image_version: string | null } | undefined;

    if (!issue) {
      throw createError({
        statusCode: 404,
        message: `Issue with ID ${id} not found`,
      });
    }

    const hash = issue.image_version;
    const image = hash && (await readImage(db, hash));

    if (!image) {
      throw createError({
        statusCode: 404,
        message: `No image found for issue ${id}`,
      });
    }

    const source = image.data;

    if (variantName === "original") {
      setResponseHeader(event, "Content-Type", image.mimeType);
      setResponseHeader(event, "Cache-Control", "public, max-age=3600");
      return source;
    }

    const variant: { width: number; height: number; maxBytes?: number } =
      IMAGE_VARIANTS[variantName];
    const { width, height, maxBytes } = variant;

    // De ETag omvat de bron en de uitvoerinstellingen.
    const etag = `"${createHash("sha256")
      .update(
        `jpeg-inside-${width}x${height}-${maxBytes ?? ""}-v${ATTRIBUTION_VERSION}:`,
      )
      .update(hash)
      .digest("hex")}"`;
    setResponseHeader(event, "ETag", etag);
    setResponseHeader(
      event,
      "Cache-Control",
      "public, max-age=0, must-revalidate",
    );
    if (
      getHeader(event, "if-none-match")
        ?.split(",")
        .some(
          (value) =>
            value.trim().replace(/^W\//, "") === etag || value.trim() === "*",
        )
    ) {
      setResponseStatus(event, 304);
      return;
    }

    let resized: Buffer;
    try {
      resized = await sharp(source, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize(width, height, { fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .png()
        .toBuffer();
    } catch (error) {
      console.error("Afbeelding verwerken mislukt:", error);
      throw createError({
        statusCode: 500,
        message: "Afbeelding kon niet worden verwerkt",
      });
    }

    // Verlaag de JPEG-kwaliteit totdat de bytegrens gehaald is.
    for (const quality of maxBytes ? qualities : qualities.slice(0, 1)) {
      const result = await sharp(resized)
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
      if (!maxBytes || result.length <= maxBytes) {
        setResponseHeader(event, "Content-Type", "image/jpeg");
        setResponseHeader(event, "Content-Length", result.length);
        return result;
      }
    }
    throw createError({
      statusCode: 500,
      message: "Afbeelding overschrijdt de maximale bestandsgrootte",
    });
  },
  { maxAge: 604800, getKey: imageCacheKey },
);
