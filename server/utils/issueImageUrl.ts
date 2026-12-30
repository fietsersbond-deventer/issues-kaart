/**
 * Version of the issue image: the hash of the first stored image in the
 * description, or `null` without one. Stored in issues.image_version on every
 * write, so lists can build image URLs without reading the descriptions.
 */
export function getImageVersion(
  description: string | null | undefined,
): string | null {
  return (
    description?.match(
      /<img[^>]*?\ssrc=["']\/api\/images\/([0-9a-f]{64})["']/i,
    )?.[1] ?? null
  );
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
