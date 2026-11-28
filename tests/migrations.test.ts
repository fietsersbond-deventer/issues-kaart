import { DatabaseSync } from "node:sqlite";
import fs, { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("dotenv", () => ({ config: () => ({}) }));
let dir: string, path: string;
const migrationFiles = readdirSync("server/database/migrations").filter(
  (file) => /\.(sql|js)$/.test(file),
);
let runMigrations: typeof import("../server/database/runMigrations").runMigrations;
beforeEach(async () => {
  vi.resetModules();
  dir = mkdtempSync(join(tmpdir(), "issues-migrations-"));
  path = join(dir, "test.sqlite");
  vi.stubEnv("NUXT_DB_PATH", path);
  for (const name of ["NAME", "SHORT_NAME", "WEBSITE", "CONTACT_URL"])
    vi.stubEnv(
      `NUXT_PUBLIC_ORGANIZATION_${name}`,
      name === "NAME" ? "Test <Organization>" : "",
    );
  vi.spyOn(console, "log").mockImplementation(() => {});
  runMigrations = (await import("../server/database/runMigrations"))
    .runMigrations;
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
it("creates the real schema and safely skips every previously applied migration on the next run", async () => {
  await runMigrations();
  const db = new DatabaseSync(path);
  const count = db.prepare("SELECT COUNT(*) AS n FROM _hub_migrations").get()!
    .n;
  expect(count).toBe(migrationFiles.length);
  expect(
    db.prepare("SELECT text FROM text WHERE key = 'intro.content'").get()!.text,
  ).toContain("Test &lt;Organization&gt;");
  db.exec(
    "INSERT INTO users (username, password_hash) VALUES ('keep@example.test', 'test')",
  );
  await runMigrations();
  expect(db.prepare("SELECT COUNT(*) AS n FROM _hub_migrations").get()!.n).toBe(
    count,
  );
  expect(db.prepare("SELECT username FROM users").all()).toEqual([
    { username: "keep@example.test" },
  ]);
  expect(
    db
      .prepare("PRAGMA table_info(issues)")
      .all()
      .map((row) => row.name),
  ).toContain("plain_text");
  expect(
    db
      .prepare("PRAGMA table_info(comments)")
      .all()
      .map((row) => row.name),
  ).toEqual([
    "id",
    "issue_id",
    "author_id",
    "body",
    "created_at",
    "updated_at",
    "deleted_at",
  ]);
  const indexes = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
    .all()
    .map((row) => row.name);
  expect(indexes).toEqual(
    expect.arrayContaining([
      "idx_issues_legend_id",
      "idx_issues_updated_by_user_id",
      "idx_text_updated_by_user_id",
    ]),
  );
  expect(indexes).not.toContain("idx_refresh_tokens_token");
  expect(indexes).not.toContain("idx_issue_tags_issue_id");
  expect(
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'issue_tags_new'",
      )
      .get(),
  ).toBeUndefined();
  db.close();
  vi.stubGlobal("defineNitroPlugin", <T>(plugin: T) => plugin);
  try {
    const plugin = (await import("../server/plugins/run-migrations")).default;
    await plugin({} as never);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("backfills searchable text for existing rich descriptions, including empty content", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(
      "CREATE TABLE issues (id INTEGER PRIMARY KEY, description TEXT, plain_text TEXT)",
    );
    db.prepare("INSERT INTO issues (id, description) VALUES (?, ?)").run(
      1,
      "<p>First</p><script>unsafe()</script><p>Second</p>",
    );
    db.prepare("INSERT INTO issues (id, description) VALUES (?, ?)").run(2, "");
    db.prepare("INSERT INTO issues (id, description) VALUES (?, ?)").run(
      3,
      null,
    );
    const { default: populate } =
      await import("../server/database/migrations/0014_populate_plain_text.js");
    populate(db);
    expect(
      db.prepare("SELECT id, plain_text FROM issues ORDER BY id").all(),
    ).toEqual([
      { id: 1, plain_text: "First Second" },
      { id: 2, plain_text: "" },
      { id: 3, plain_text: "" },
    ]);
  } finally {
    db.close();
  }
});

it("backfills unique normalized slugs for existing issues", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE issues (id INTEGER PRIMARY KEY, title TEXT)");
    db.exec(
      "INSERT INTO issues (id, title) VALUES (1, 'De Brink op slot'), (2, 'De Brink op slot'), (3, '123')",
    );
    const { default: addIssueSlugs } =
      await import("../server/database/migrations/0016_add_issue_slugs.js");
    addIssueSlugs(db);
    expect(db.prepare("SELECT id, slug FROM issues ORDER BY id").all()).toEqual(
      [
        { id: 1, slug: "de-brink-op-slot" },
        { id: 2, slug: "de-brink-op-slot-2" },
        { id: 3, slug: "onderwerp-123" },
      ],
    );
  } finally {
    db.close();
  }
});

it("backfills the image version of existing issues", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE issues (id INTEGER PRIMARY KEY, description TEXT)");
    const insert = db.prepare(
      "INSERT INTO issues (id, description) VALUES (?, ?)",
    );
    const withImage =
      '<p>Tekst</p><img src="data:image/png;base64,aGVsbG8="><img src="data:image/png;base64,bmV3">';
    insert.run(1, withImage);
    insert.run(2, '<p>Geen afbeelding</p><img src="https://img.test/a.png">');
    insert.run(3, null);
    const { default: addIssueImageVersion } =
      await import("../server/database/migrations/0021_add_issue_image_version.js");
    addIssueImageVersion(db);
    // Same version as the server computes on every write.
    const { getImageVersion } = await import("../server/utils/extractImageUrl");
    expect(
      db.prepare("SELECT id, image_version FROM issues ORDER BY id").all(),
    ).toEqual([
      { id: 1, image_version: getImageVersion(withImage) },
      { id: 2, image_version: null },
      { id: 3, image_version: null },
    ]);
    expect(getImageVersion(withImage)).toMatch(/^[0-9a-f]{64}$/);
  } finally {
    db.close();
  }
});

it("does not mark a failed migration as applied and can retry after a read failure", async () => {
  const listing = vi
    .spyOn(fs, "readdirSync")
    .mockReturnValueOnce(["missing.sql"] as never);
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await expect(runMigrations()).rejects.toThrow("ENOENT");
    const failed = new DatabaseSync(path);
    try {
      expect(
        failed.prepare("SELECT COUNT(*) AS n FROM _hub_migrations").get()!.n,
      ).toBe(0);
    } finally {
      failed.close();
    }
  } finally {
    listing.mockRestore();
    error.mockRestore();
  }
  await runMigrations();
  const recovered = new DatabaseSync(path);
  try {
    expect(
      recovered.prepare("SELECT COUNT(*) AS n FROM _hub_migrations").get()!.n,
    ).toBe(migrationFiles.length);
  } finally {
    recovered.close();
  }
});
