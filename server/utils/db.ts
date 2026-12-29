import { DatabaseSync } from "node:sqlite";

let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!db) {
    const dbPath =
      process.env.NUXT_DB_PATH || "server/database/fietsersbond.db";
    // Wacht even als de database bezet is, bijvoorbeeld door een back-up.
    db = new DatabaseSync(dbPath, { timeout: 5000 });
  }
  return db;
}
