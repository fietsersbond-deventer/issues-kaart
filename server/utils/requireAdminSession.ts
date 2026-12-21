import type { H3Event, EventHandlerRequest } from "h3";

/**
 * Alleen voor admins. De rol komt uit event.context.user, die de middleware
 * bij elk verzoek uit de database haalt; een gewone ingelogde gebruiker
 * controleer je met requireUserSession van nuxt-auth-utils.
 */
export function requireAdminSession(event: H3Event<EventHandlerRequest>) {
  const user = event.context.user;
  if (!user) {
    throw createError({
      statusCode: 401,
      message: "Unauthorized",
    });
  }
  if (user.role !== "admin") {
    throw createError({
      statusCode: 403,
      message: "Admin access required",
    });
  }
}
