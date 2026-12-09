import { randomBytes } from "crypto";
import { getDb } from "./db";
import { hashToken } from "./tokenUtils";
import { escapeHtml } from "~~/shared/utils/escapeHtml";

/** Een link die de gebruiker zelf per mail heeft aangevraagd. */
export const RESET_LINK_VALID_DAYS = 1;
/**
 * Een link die een admin maakt: voor een nieuwe gebruiker, of om door te
 * sturen als de mail niet aankwam. De admin heeft soms even nodig om de
 * gebruiker te bereiken.
 */
export const ADMIN_LINK_VALID_DAYS = 7;

type MailRecipient = { username: string; name: string | null };

/**
 * Maakt een resettoken voor de gebruiker en vervangt een eerder token. Alleen
 * de hash wordt bewaard: het token zelf bestaat alleen in de teruggegeven link.
 */
export function createPasswordResetToken(userId: number, validDays: number) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + validDays);

  const db = getDb();
  db.prepare("DELETE FROM password_reset_tokens WHERE user_id = ?").run(userId);
  db.prepare(
    "INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES (?, ?, ?)",
  ).run(userId, hashToken(token), expiresAt.toISOString());

  return { token, expiresAt: expiresAt.toISOString() };
}

/** De gebruiker van een geldig (niet verlopen) resettoken, of undefined. */
export function findPasswordResetUserId(token: unknown): number | undefined {
  if (typeof token !== "string" || !token) return undefined;
  const row = getDb()
    .prepare(
      "SELECT user_id FROM password_reset_tokens " +
        "WHERE token = ? AND julianday(expires_at) > julianday('now')",
    )
    .get(hashToken(token)) as { user_id: number } | undefined;
  return row?.user_id;
}

export function deletePasswordResetTokens(userId: number) {
  getDb()
    .prepare("DELETE FROM password_reset_tokens WHERE user_id = ?")
    .run(userId);
}

export function passwordResetLink(token: string) {
  const appUrl = process.env.NUXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${appUrl.replace(/\/$/, "")}/reset-password/${token}`;
}

function validity(days: number) {
  return days === 1 ? "één dag" : `${days} dagen`;
}

/**
 * Mailt de link. Een nieuwe gebruiker krijgt een uitnodiging, een bestaande
 * gebruiker een resetmail. Gooit een fout als de mail niet verstuurd kan
 * worden.
 */
export async function sendPasswordResetMail(
  user: MailRecipient,
  link: string,
  { validDays, invitation }: { validDays: number; invitation: boolean },
) {
  const { sendMail } = useNodeMailer();
  const greeting = user.name || user.username;
  const subject = invitation
    ? "Je account is aangemaakt"
    : "Wachtwoord opnieuw instellen";
  const intro = invitation
    ? "Er is een account voor je aangemaakt. Klik op onderstaande link om je wachtwoord in te stellen:"
    : "Klik op onderstaande link om een nieuw wachtwoord in te stellen:";
  const ignore = invitation
    ? "Verwacht je dit account niet, dan kun je deze e-mail negeren."
    : "Als je dit niet hebt aangevraagd, kun je deze e-mail veilig negeren.";

  await sendMail({
    subject,
    to: user.username,
    html: `
<!DOCTYPE html>
<body>
    <h2>${escapeHtml(subject)}</h2>
    <p>Hallo ${escapeHtml(greeting)},</p>
    <p>${escapeHtml(intro)}</p>

    <a href="${escapeHtml(link)}" class="button">Wachtwoord instellen</a>

    <p>Deze link is ${validity(validDays)} geldig.</p>

    <p>${escapeHtml(ignore)}</p>

    <div class="footer">
        <p>Met vriendelijke groet,<br>
        Het Fietsersbond team</p>
    </div>
</body>
</html>`,
    text: `Hallo ${greeting},

${intro}

${link}

Deze link is ${validity(validDays)} geldig.

${ignore}
`,
  });
}

/**
 * Voor adminroutes: probeert de link te mailen, maar een geweigerde mail is
 * geen fout, omdat de admin de link ook op een andere manier kan doorsturen.
 */
export async function trySendPasswordResetMail(
  user: MailRecipient,
  link: string,
  options: { validDays: number; invitation: boolean },
): Promise<boolean> {
  try {
    await sendPasswordResetMail(user, link, options);
    return true;
  } catch (error) {
    console.error("Versturen van de wachtwoordmail mislukt:", error);
    return false;
  }
}

/**
 * Opgeslagen voor een gebruiker die nog geen wachtwoord heeft ingesteld. Het
 * is geen bcrypt-hash, dus geen enkel wachtwoord past erop.
 */
export const NO_PASSWORD_HASH = "!";
