import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "node:url";
import { config } from "dotenv";
import { withTransaction } from "../utils/withTransaction";

// Load environment variables from .env file
config();

const MIGRATION_TABLE = "_hub_migrations";
// test whether env variable is set. Throw error if not set
if (!process.env.NUXT_DB_PATH) {
  throw new Error("NUXT_DB_PATH environment variable is not set.");
}
const DB_PATH = process.env.NUXT_DB_PATH;

const MIGRATIONS_DIR = path.resolve(
  process.cwd(),
  "server/database/migrations",
);

async function loadMigration(
  file: string,
): Promise<(db: DatabaseSync) => unknown> {
  if (file.endsWith(".sql")) {
    const sql = fs.readFileSync(file, "utf8");
    return (db) => db.exec(sql);
  }
  const migration = await import(pathToFileURL(file).href);
  if (typeof migration.default !== "function") {
    throw new Error("JavaScript migration must have a default function export");
  }
  return migration.default;
}

/**
 * Voert elke nieuwe migratie uit in een eigen transactie, samen met de
 * registratie ervan. Een migratie gebruikt dus zelf geen BEGIN of COMMIT.
 */
export async function runMigrations() {
  // Verwijzingen worden niet bewaakt: anders wist het herbouwen van een tabel
  // ook de rijen die ernaar verwijzen. Binnen een transactie kan dat niet uit.
  const db = new DatabaseSync(DB_PATH, {
    enableForeignKeyConstraints: false,
    // Wacht even als de database bezet is, net als getDb.
    timeout: 5000,
  });

  db.exec(`CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE,
    applied_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);

  const appliedRows = db
    .prepare(`SELECT name FROM ${MIGRATION_TABLE}`)
    .all() as { name: string }[];
  const applied = new Set(appliedRows.map((row) => row.name));

  const migrationFiles = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith(".sql") || file.endsWith(".js"))
    .sort();

  let hasNewMigrations = false;
  for (const fileName of migrationFiles) {
    const file = path.join(MIGRATIONS_DIR, fileName);
    const name = path.parse(file).name;
    if (applied.has(name)) continue;
    try {
      const migrate = await loadMigration(file);
      withTransaction(db, () => {
        if (migrate(db) instanceof Promise) {
          throw new Error("JavaScript migration must not be async");
        }
        db.prepare(`INSERT INTO ${MIGRATION_TABLE} (name) VALUES (?)`).run(
          name,
        );
      });
      hasNewMigrations = true;
      console.log(`Migration applied: ${name}`);
    } catch (err) {
      console.error(`Migration failed: ${name}`);
      db.close();
      throw err;
    }
  }

  // Geeft ruimte vrij die migraties achterlaten; kan niet in een transactie.
  if (hasNewMigrations) {
    try {
      db.exec("VACUUM");
    } catch (error) {
      // Alleen het bestand blijft groter; de server kan gewoon starten.
      console.error("Database verkleinen mislukt:", error);
    }
  }

  db.close();
}

if (import.meta.main) {
  runMigrations().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
