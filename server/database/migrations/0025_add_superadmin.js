/** Zelfde waarde als NO_PASSWORD_HASH in server/utils/passwordResetTokens.ts. */
const NO_PASSWORD_HASH = "!";

/**
 * Maakt de gebruiker uit NUXT_SUPERADMIN_EMAIL superadmin, en maakt hem aan als
 * hij nog niet bestaat. Een nieuwe superadmin heeft nog geen wachtwoord en
 * stelt dat in via 'Wachtwoord vergeten'.
 */
export default function addSuperadmin(db, env = process.env) {
  const email = env.NUXT_SUPERADMIN_EMAIL?.trim();
  if (!email || !/^[^\s<>@]+@[^\s<>@]+$/.test(email)) {
    throw new Error(
      "NUXT_SUPERADMIN_EMAIL ontbreekt of is geen e-mailadres. Zet het e-mailadres van de superadmin in .env of in ecosystem.config.cjs.",
    );
  }
  const updated = db
    .prepare("UPDATE users SET role = 'superadmin' WHERE username = ?")
    .run(email);
  if (updated.changes === 0) {
    db.prepare(
      "INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'superadmin')",
    ).run(email, NO_PASSWORD_HASH);
  }
}
