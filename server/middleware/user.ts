import { extendSession, findSessionUser } from "../utils/sessions";
import { isSameOrigin } from "../utils/isSameOrigin";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Zet event.context.user op de gebruiker van de sessiecookie, zoals die nu in
 * de database staat. Een ingetrokken of verlopen sessie wordt gewist, zodat
 * ook requireUserSession van nuxt-auth-utils hem niet meer accepteert.
 * Een actieve sessie wordt verlengd, met een nieuwe cookie.
 * Een wijzigende request van een andere origin wordt geweigerd (CSRF).
 */
export default defineEventHandler(async (event) => {
  if (!SAFE_METHODS.has(event.method) && !isSameOrigin(event.headers)) {
    throw createError({ statusCode: 403, message: "Cross-origin request" });
  }
  event.context.user = null;
  const session = await getUserSession(event);
  const token = session.secure?.sessionToken;
  if (!token) return;
  const user = findSessionUser(token);
  if (!user) {
    await clearUserSession(event);
    return;
  }
  event.context.user = user;
  if (extendSession(token)) {
    await replaceUserSession(event, {
      user: session.user,
      secure: session.secure,
    });
  }
});
