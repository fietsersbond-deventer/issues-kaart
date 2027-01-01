// Tests voor getDb (server/utils/db.ts) en de verbinding van runMigrations, met
// een echt SQLite-bestand in een tijdelijke map. Een aparte thread houdt de
// database bezet, zoals een back-up. Mocks: dotenv (leest geen .env).
import fs, { mkdtempSync, rmSync } from "node:fs";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("dotenv", () => ({ config: () => ({}) }));

const BUSY_MS = 200;

let dir: string;
let getDb: typeof import("../../server/utils/db").getDb;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "issues-db-"));
  vi.stubEnv("NUXT_DB_PATH", join(dir, "test.sqlite"));
  vi.resetModules();
  ({ getDb } = await import("../../server/utils/db"));
});

afterEach(() => {
  getDb().close();
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** Vergrendelt de database vanuit een andere thread, BUSY_MS lang. */
async function lockDatabase() {
  const worker = new Worker(
    `const { DatabaseSync } = require("node:sqlite");
     const { parentPort, workerData } = require("node:worker_threads");
     const db = new DatabaseSync(workerData.path);
     db.exec("BEGIN IMMEDIATE");
     parentPort.postMessage("locked");
     setTimeout(() => { db.exec("COMMIT"); db.close(); }, workerData.busyMs);`,
    {
      eval: true,
      workerData: { path: process.env.NUXT_DB_PATH, busyMs: BUSY_MS },
    },
  );
  await once(worker, "message");
}

it("wacht met opslaan tot een bezette database weer vrij is", async () => {
  getDb().exec("CREATE TABLE names (name TEXT)");
  await lockDatabase();

  getDb().exec("INSERT INTO names VALUES ('Brink')");

  expect(getDb().prepare("SELECT name FROM names").all()).toEqual([
    { name: "Brink" },
  ]);
});

it("wacht met migreren tot een bezette database weer vrij is", async () => {
  const { runMigrations } = await import("../../server/database/runMigrations");
  // Zonder migraties schrijft runMigrations alleen zijn eigen tabel.
  vi.spyOn(fs, "readdirSync").mockReturnValueOnce([]);
  await lockDatabase();

  await runMigrations();

  expect(getDb().prepare("SELECT name FROM _hub_migrations").all()).toEqual([]);
});
