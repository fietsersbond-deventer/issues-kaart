import type { H3Event, EventHandlerRequest } from "h3";
import { hasAdminRights } from "~~/shared/utils/roles";

/**
 * Alleen voor admins en superadmins. De rol komt uit event.context.user, die de middleware
 * bij elke request uit de database haalt; een gewone ingelogde gebruiker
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
  if (!hasAdminRights(user.role)) {
    throw createError({
      statusCode: 403,
      message: "Admin access required",
    });
  }
}
