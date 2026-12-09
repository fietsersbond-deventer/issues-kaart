import { createHash } from "node:crypto";

/**
 * Refresh- en resettokens worden voortaan als SHA-256-hash opgeslagen (zie
 * hashToken in server/utils/tokenUtils.ts; een migratie kan geen TypeScript
 * importeren). Bestaande tokens worden ter plekke gehasht, zodat uitgegeven
 * sessies en resetlinks blijven werken.
 */
export default function hashTokens(db) {
  const hash = (token) => createHash("sha256").update(token).digest("hex");
  for (const table of ["refresh_tokens", "password_reset_tokens"]) {
    const rows = db.prepare(`SELECT id, token FROM ${table}`).all();
    const update = db.prepare(`UPDATE ${table} SET token = ? WHERE id = ?`);
    for (const { id, token } of rows) update.run(hash(String(token)), id);
  }
}
