import { createHash, randomBytes } from "crypto";
import type { SessionUser } from "../database/schema";
import { disconnectUser } from "../realtime/gateway";
import { getDb } from "./db";

// Sessies staan in de tabel refresh_tokens: die heeft precies de kolommen die
// een sessie nodig heeft (gebruiker, gehasht token, vervaldatum).

/** Zo lang blijft een sessie geldig; gelijk aan de maxAge van de sessiecookie. */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

/**
 * Tokens worden als SHA-256-hash opgeslagen, zodat een gelekte database (of
 * backup) geen bruikbare sessies of resetlinks bevat. De tokens zijn lang en
 * willekeurig, dus een snelle hash zonder salt volstaat.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Maakt een sessie aan en geeft het token terug dat in de sessiecookie komt. */
export function createSession(userId: number): string {
  const token = randomBytes(40).toString("hex");
  const db = getDb();
  db.prepare(
    "DELETE FROM refresh_tokens WHERE julianday(expires_at) <= julianday('now')",
  ).run();
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  db.prepare(
    "INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES (?, ?, ?)",
  ).run(userId, hashToken(token), expiresAt.toISOString());
  return token;
}

/**
 * De gebruiker van een geldige sessie, zoals die nu in de database staat: zo
 * geldt een andere rol of naam meteen. Undefined als de sessie is ingetrokken
 * of verlopen.
 */
export function findSessionUser(token: string): SessionUser | undefined {
  const user = getDb()
    .prepare(
      `SELECT u.id, u.username, u.name, u.role FROM refresh_tokens s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND julianday(s.expires_at) > julianday('now')`,
    )
    .get(hashToken(token)) as SessionUser | undefined;
  return user ? { ...user } : undefined;
}

/**
 * Verlengt een sessie die over de helft van haar termijn is, zodat een actieve
 * gebruiker ingelogd blijft. True als de sessie verlengd is: dan moet ook de
 * cookie opnieuw gezet worden. Zo wordt er niet bij elke request geschreven.
 */
export function extendSession(token: string): boolean {
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  const result = getDb()
    .prepare(
      `UPDATE refresh_tokens SET expires_at = ?
       WHERE token = ? AND julianday(expires_at) < julianday('now', ?)`,
    )
    .run(
      expiresAt.toISOString(),
      hashToken(token),
      `+${SESSION_MAX_AGE_SECONDS / 2} seconds`,
    );
  return result.changes > 0;
}

export function revokeSession(token: string) {
  getDb()
    .prepare("DELETE FROM refresh_tokens WHERE token = ?")
    .run(hashToken(token));
}

export function revokeAllUserSessions(userId: number) {
  getDb().prepare("DELETE FROM refresh_tokens WHERE user_id = ?").run(userId);
  disconnectUser(userId);
}
