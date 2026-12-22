import type { H3Event, EventHandlerRequest } from "h3";
import type { AdminSection } from "~~/shared/utils/adminSections";
import { hasAdminRights } from "~~/shared/utils/roles";
import { sectionsOpenToUsers } from "~~/server/utils/sectionsOpenToUsers";

/**
 * Admins mogen elk beheeronderdeel gebruiken; een gewone gebruiker alleen de
 * onderdelen die een superadmin voor gebruikers open heeft gezet.
 */
export function requireSectionAccess(
  event: H3Event<EventHandlerRequest>,
  section: AdminSection,
) {
  const user = event.context.user;
  if (!user) {
    throw createError({ statusCode: 401, message: "Unauthorized" });
  }
  if (hasAdminRights(user.role)) return;
  if (!sectionsOpenToUsers().includes(section)) {
    throw createError({
      statusCode: 403,
      message: "Geen toegang tot dit beheeronderdeel",
    });
  }
}
