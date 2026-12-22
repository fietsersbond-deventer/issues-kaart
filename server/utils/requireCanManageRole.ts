import type { H3Event, EventHandlerRequest } from "h3";

/**
 * Mag de ingelogde gebruiker iemand met deze rol beheren? Alleen een
 * superadmin mag een superadmin aanmaken, wijzigen of verwijderen, of iemand
 * superadmin maken.
 */
export function requireCanManageRole(
  event: H3Event<EventHandlerRequest>,
  role: unknown,
) {
  if (role === "superadmin" && event.context.user?.role !== "superadmin") {
    throw createError({
      statusCode: 403,
      message: "Alleen een superadmin kan superadmins beheren",
    });
  }
}
