/**
 * De beheeronderdelen die een superadmin open kan zetten voor gewone
 * gebruikers. Gebruikers en Toegang horen er niet bij: die zijn altijd alleen
 * voor admins.
 */
export const ADMIN_SECTIONS = [
  "categories",
  "tags",
  "texts",
  "import",
] as const;
export type AdminSection = (typeof ADMIN_SECTIONS)[number];

export function isAdminSection(value: unknown): value is AdminSection {
  return ADMIN_SECTIONS.includes(value as AdminSection);
}
