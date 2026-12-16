/**
 * De verkleinde versies die de image-endpoint maakt. Alleen deze: elk ander
 * formaat zou de server laten rekenen en een eigen cache-entry opleveren.
 */
export const IMAGE_VARIANTS = {
  /** Lijsten, tooltips en printweergave. */
  thumbnail: { width: 300, height: 300 },
  /** og:image voor sociale media. */
  socialPreview: { width: 1200, height: 630, maxBytes: 1_000_000 },
} as const;

export type ImageVariantName = keyof typeof IMAGE_VARIANTS;

type ImageVariant = { width?: number; height?: number; maxBytes?: number };

const PARAMS = ["width", "height", "maxBytes"] as const;

/** Voegt de parameters van een formaat toe aan een afbeeldings-URL. */
export function imageVariantUrl(
  imageUrl: string,
  name: ImageVariantName,
): string {
  const variant: ImageVariant = IMAGE_VARIANTS[name];
  const query = PARAMS.filter((param) => variant[param] !== undefined)
    .map((param) => `${param}=${variant[param]}`)
    .join("&");
  return `${imageUrl}${imageUrl.includes("?") ? "&" : "?"}${query}`;
}

/**
 * Het formaat bij deze queryparameters: "original" zonder afmetingen, de naam
 * van een formaat bij een exacte match, en anders undefined.
 */
export function parseImageVariant(
  query: Record<string, unknown>,
): ImageVariantName | "original" | undefined {
  const given = PARAMS.filter((param) => query[param] !== undefined);
  if (given.length === 0) return "original";

  return (Object.keys(IMAGE_VARIANTS) as ImageVariantName[]).find((name) => {
    const variant: ImageVariant = IMAGE_VARIANTS[name];
    return PARAMS.every((param) =>
      variant[param] === undefined
        ? query[param] === undefined
        : query[param] === String(variant[param]),
    );
  });
}
