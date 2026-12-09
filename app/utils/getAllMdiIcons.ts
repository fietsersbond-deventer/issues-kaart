import type { MdiIcon } from "~~/shared/types/MdiIcon";

export type { MdiIcon };

/**
 * Alle MDI-iconen met tags en aliassen, van de eigen server (uit het lokale
 * Iconify-pakket). Een lege lijst als dat niet lukt.
 */
export async function getAllMdiIcons(): Promise<MdiIcon[]> {
  try {
    return await $fetch<MdiIcon[]>("/api/icons/mdi");
  } catch (error) {
    console.error("Failed to fetch MDI icons:", error);
    return [];
  }
}

/**
 * Get all unique tags from icons for dropdown options
 */
export function getTagOptions(
  icons: MdiIcon[],
): Array<{ title: string; value: string }> {
  // Collect all tags
  const tagCounts: Record<string, number> = {};

  icons.forEach((icon) => {
    icon.tags.forEach((tag) => {
      tagCounts[tag] = (tagCounts[tag] || 0) + 1;
    });
  });

  // Convert to dropdown options and sort by frequency
  return Object.entries(tagCounts)
    .sort(([, a], [, b]) => b - a) // Sort by count descending
    .map(([tag, count]) => ({
      title: `${tag} (${count})`,
      value: tag,
    }));
}

/**
 * Get icons by tag
 */
export function getIconsByTag(icons: MdiIcon[], tag: string): MdiIcon[] {
  return icons.filter((icon) =>
    icon.tags.some((iconTag) => iconTag.toLowerCase() === tag.toLowerCase()),
  );
}

/**
 * Search icons by name or tags
 */
export function searchIcons(icons: MdiIcon[], query: string): MdiIcon[] {
  const searchTerm = query.toLowerCase();
  return icons.filter(
    (icon) =>
      icon.name.toLowerCase().includes(searchTerm) ||
      icon.tags.some((tag) => tag.toLowerCase().includes(searchTerm)) ||
      icon.aliases.some((alias) => alias.toLowerCase().includes(searchTerm)),
  );
}

/**
 * Transport and bicycle related categories in MDI
 */
export const TRANSPORT_CATEGORIES = [
  "transportation",
  "automotive",
  "bicycle",
  "sign",
  "places",
  "navigation",
];

/**
 * Get all transport-related icons
 */
export function getTransportIcons(icons: MdiIcon[]): MdiIcon[] {
  return icons.filter(
    (icon) =>
      TRANSPORT_CATEGORIES.includes(icon.category.toLowerCase()) ||
      icon.tags.some((tag) =>
        [
          "transport",
          "bicycle",
          "bike",
          "car",
          "bus",
          "train",
          "road",
          "traffic",
          "sign",
        ].includes(tag.toLowerCase()),
      ),
  );
}
