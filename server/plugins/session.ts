import { findSessionUser, revokeSession } from "../utils/sessions";

export default defineNitroPlugin(() => {
  // Uitloggen (DELETE /api/_auth/session): trek de sessie ook in de database in.
  sessionHooks.hook("clear", (session) => {
    const token = session.secure?.sessionToken;
    if (token) revokeSession(token);
  });

  // De browser krijgt de gebruiker zoals die nu in de database staat, zodat een
  // andere naam of rol meteen zichtbaar is.
  sessionHooks.hook("fetch", async (session, event) => {
    const token = session.secure?.sessionToken;
    const user = token ? findSessionUser(token) : undefined;
    if (!user) return;
    if (JSON.stringify(user) !== JSON.stringify(session.user)) {
      await replaceUserSession(event, { ...session, user });
    }
  });
});
