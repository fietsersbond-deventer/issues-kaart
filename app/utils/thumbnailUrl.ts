import { imageVariantUrl } from "~~/shared/utils/imageVariants";

/** Voegt grootteparameters toe zodat de image-endpoint een kleine versie levert. */
export function thumbnailUrl(imageUrl: string): string {
  return imageVariantUrl(imageUrl, "thumbnail");
}
