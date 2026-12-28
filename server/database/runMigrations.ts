import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "node:url";
import { config } from "dotenv";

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

export async function runMigrations() {
  const db = new DatabaseSync(DB_PATH);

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

  for (const fileName of migrationFiles) {
    const file = path.join(MIGRATIONS_DIR, fileName);
    const name = path.parse(file).name;
    if (applied.has(name)) continue;
    try {
      if (file.endsWith(".sql")) {
        db.exec(fs.readFileSync(file, "utf8"));
      } else {
        const migration = await import(pathToFileURL(file).href);
        if (typeof migration.default !== "function") {
          throw new Error(
            "JavaScript migration must have a default function export",
          );
        }
        await migration.default(db);
      }
      db.prepare(`INSERT INTO ${MIGRATION_TABLE} (name) VALUES (?)`).run(name);
      console.log(`Migration applied: ${name}`);
    } catch (err) {
      console.error(`Migration failed: ${name}`);
      db.close();
      throw err;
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
