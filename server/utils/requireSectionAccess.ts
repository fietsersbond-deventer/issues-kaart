import type { H3Event, EventHandlerRequest } from "h3";
import type { AdminSection } from "~~/shared/utils/adminSections";
import { canUseSection } from "~~/server/utils/canUseSection";

export function requireSectionAccess(
  event: H3Event<EventHandlerRequest>,
  section: AdminSection,
) {
  const user = event.context.user;
  if (!user) {
    throw createError({ statusCode: 401, message: "Unauthorized" });
  }
  if (!canUseSection(user, section)) {
    throw createError({
      statusCode: 403,
      message: "Geen toegang tot dit beheeronderdeel",
    });
  }
}
