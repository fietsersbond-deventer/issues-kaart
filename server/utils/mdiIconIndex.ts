import type { MdiIcon } from "~~/shared/types/MdiIcon";

/**
 * Bouwt de lijst voor de icoonkiezer uit een Iconify-iconenset en de
 * categorieën daarvan. De categorieën van Iconify zijn de tags van MDI.
 */
export function buildMdiIconIndex(
  set: {
    icons: Record<string, unknown>;
    aliases?: Record<string, { parent: string }>;
  },
  categories: Record<string, string[]>,
): MdiIcon[] {
  const tags = new Map<string, string[]>();
  for (const [category, names] of Object.entries(categories)) {
    for (const name of names) {
      tags.set(name, [...(tags.get(name) ?? []), category]);
    }
  }
  const aliases = new Map<string, string[]>();
  for (const [alias, { parent }] of Object.entries(set.aliases ?? {})) {
    aliases.set(parent, [...(aliases.get(parent) ?? []), alias]);
  }
  return Object.keys(set.icons).map((name) => {
    const iconTags = tags.get(name) ?? [];
    return {
      name: `mdi-${name}`,
      tags: iconTags,
      category: iconTags[0] ?? "uncategorized",
      aliases: aliases.get(name) ?? [],
    };
  });
}
