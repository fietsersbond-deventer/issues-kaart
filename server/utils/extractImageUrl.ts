import { createHash } from "node:crypto";

/**
 * Extract the first image data URL from HTML description
 * @param description HTML string that may contain an img tag with data URL
 * @returns The data URL string or null if no image found
 */
export function extractImageUrl(
  description: string | null | undefined,
): string | null {
  if (!description) return null;

  const imgMatch = description.match(/<img[^>]+src=["'](data:[^"']+)["']/i);
  return imgMatch && imgMatch[1] ? imgMatch[1] : null;
}

/**
 * Version of the issue image: a hash of its data URL, or `null` without an
 * image. Stored in issues.image_version on every write, so lists can build
 * image URLs without reading the (large) descriptions.
 */
export function getImageVersion(
  description: string | null | undefined,
): string | null {
  const dataUrl = extractImageUrl(description);
  // Only another image changes the version, not the surrounding text.
  return dataUrl ? createHash("sha256").update(dataUrl).digest("hex") : null;
}

/** Image URL of an issue from its stored image version. */
export function issueImageUrl(
  id: number,
  imageVersion: string | null | undefined,
): string | null {
  return imageVersion ? `/api/issues/${id}/image?v=${imageVersion}` : null;
}

export function getIssueImageUrl(
  id: number,
  description: string | null | undefined,
): string | null {
  return issueImageUrl(id, getImageVersion(description));
}
