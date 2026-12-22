import type { AdminSection } from "~~/shared/utils/adminSections";
import { hasAdminRights } from "~~/shared/utils/roles";
import { sectionsOpenToUsers } from "~~/server/utils/sectionsOpenToUsers";

/**
 * Admins mogen elk beheeronderdeel gebruiken; een gewone gebruiker alleen de
 * onderdelen die een superadmin voor gebruikers open heeft gezet.
 */
export function canUseSection(
  user: { role: string } | null | undefined,
  section: AdminSection,
): boolean {
  if (!user) return false;
  return hasAdminRights(user.role) || sectionsOpenToUsers().includes(section);
}
