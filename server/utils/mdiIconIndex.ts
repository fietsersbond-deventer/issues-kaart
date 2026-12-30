import type { MdiIcon } from "~~/shared/types/MdiIcon";

/**
 * Bouwt de lijst voor de icoonkiezer uit een Iconify-iconenset en de
 * categorieën daarvan. De categorieën van Iconify zijn de tags van MDI.
 */
export function buildMdiIconIndex(
  set: {
    icons: Record<string, { body: string; hidden?: boolean }>;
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
  // Iconify bewaart iconen die uit MDI zijn gehaald als hidden.
  return Object.entries(set.icons)
    .filter(([, icon]) => !icon.hidden)
    .map(([name]) => ({
      name: `mdi-${name}`,
      tags: tags.get(name) ?? [],
      aliases: aliases.get(name) ?? [],
    }));
}
