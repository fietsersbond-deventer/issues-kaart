// Databasemigraties: de migratierunner en de JS-migraties die bestaande data
// aanvullen.
//
// Echt: runMigrations met alle migraties uit server/database/migrations, op een
// SQLite-bestand in een tijdelijke map. Mocks: dotenv (leest geen .env) en de
// omgeving: het e-mailadres van de superadmin en de organisatiegegevens, waarvan
// alleen de naam is gevuld, met tekens die HTML-escaping nodig hebben.
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import fs, {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("dotenv", () => ({ config: () => ({}) }));

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const migrationFiles = readdirSync("server/database/migrations").filter(
  (file) => /\.(sql|js)$/.test(file),
);
const ORGANIZATION_NAME = "Test <Organization>";
const SUPERADMIN_EMAIL = "superadmin@example.test";

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

let dir: string;
let dbPath: string;
let runMigrations: typeof import("../../server/database/runMigrations").runMigrations;

/** Opent het migratiebestand, geeft het aan `read` en sluit het weer. */
function readDatabase<T>(read: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(dbPath);
  try {
    return read(db);
  } finally {
    db.close();
  }
}

/** Zelfde als readDatabase, maar met een lege database in het geheugen. */
function withMemoryDatabase<T>(use: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(":memory:");
  try {
    return use(db);
  } finally {
    db.close();
  }
}

function appliedMigrationCount(db: DatabaseSync) {
  return db.prepare("SELECT COUNT(*) AS n FROM _hub_migrations").get()!.n;
}

function columnNames(db: DatabaseSync, table: string) {
  return db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((row) => row.name);
}

function indexNames(db: DatabaseSync) {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
    .all()
    .map((row) => row.name);
}

/** Laat de volgende run alleen deze migratie uitvoeren, uit de tijdelijke map. */
function useOnlyMigration(name: string, source: string) {
  const file = join(dir, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, source);
  vi.spyOn(fs, "readdirSync").mockReturnValueOnce([
    relative("server/database/migrations", file),
  ] as never);
}

beforeEach(async () => {
  vi.resetModules();
  dir = mkdtempSync(join(tmpdir(), "issues-migrations-"));
  dbPath = join(dir, "test.sqlite");
  vi.stubEnv("NUXT_DB_PATH", dbPath);
  vi.stubEnv("NUXT_SUPERADMIN_EMAIL", SUPERADMIN_EMAIL);
  vi.stubEnv("NUXT_PUBLIC_ORGANIZATION_NAME", ORGANIZATION_NAME);
  for (const name of ["SHORT_NAME", "WEBSITE", "CONTACT_URL"])
    vi.stubEnv(`NUXT_PUBLIC_ORGANIZATION_${name}`, "");
  vi.spyOn(console, "log").mockImplementation(() => {});
  runMigrations = (await import("../../server/database/runMigrations"))
    .runMigrations;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("migratierunner", () => {
  it("voert elke migratie uit en registreert die als toegepast", async () => {
    await runMigrations();

    expect(readDatabase(appliedMigrationCount)).toBe(migrationFiles.length);
  });

  it("vult de introductietekst met de HTML-geëscapete organisatienaam", async () => {
    await runMigrations();

    const intro = readDatabase(
      (db) =>
        db.prepare("SELECT text FROM text WHERE key = 'intro.content'").get()!
          .text,
    );
    expect(intro).toContain("Test &lt;Organization&gt;");
  });

  it("noemt een onderwerp standaard 'onderwerp'", async () => {
    await runMigrations();

    const terms = readDatabase((db) =>
      db
        .prepare(
          "SELECT key, text FROM text WHERE key LIKE 'issue.%' ORDER BY key",
        )
        .all(),
    );
    expect(terms).toEqual([
      { key: "issue.plural", text: "onderwerpen" },
      { key: "issue.singular", text: "onderwerp" },
    ]);
  });

  it("maakt de actuele kolommen van issues en reacties aan", async () => {
    await runMigrations();

    readDatabase((db) => {
      expect(columnNames(db, "issues")).toContain("plain_text");
      expect(columnNames(db, "comments")).toEqual([
        "id",
        "issue_id",
        "author_id",
        "body",
        "created_at",
        "updated_at",
        "deleted_at",
        "plain_text",
      ]);
    });
  });

  it("zet standaard categorieën, tags en teksten open voor gebruikers, importeren niet", async () => {
    await runMigrations();

    expect(
      readDatabase((db) =>
        db
          .prepare(
            "SELECT section, open_to_users FROM admin_sections ORDER BY section",
          )
          .all(),
      ),
    ).toEqual([
      { section: "categories", open_to_users: 1 },
      { section: "import", open_to_users: 0 },
      { section: "tags", open_to_users: 1 },
      { section: "texts", open_to_users: 1 },
    ]);
  });

  it("maakt de indexen voor veelgebruikte verwijzingen aan", async () => {
    await runMigrations();

    expect(readDatabase(indexNames)).toEqual(
      expect.arrayContaining([
        "idx_issues_category_id",
        "idx_issues_updated_by_user_id",
        "idx_text_updated_by_user_id",
      ]),
    );
  });

  it("laat geen overbodige indexen of tijdelijke tabellen achter", async () => {
    await runMigrations();

    readDatabase((db) => {
      // Overbodig naast de UNIQUE- en samengestelde indexen.
      expect(indexNames(db)).not.toContain("idx_refresh_tokens_token");
      expect(indexNames(db)).not.toContain("idx_issue_tags_issue_id");
      // Hulptabel van migratie 0017.
      expect(
        db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'issue_tags_new'",
          )
          .get(),
      ).toBeUndefined();
    });
  });

  it("slaat bij een volgende run alle toegepaste migraties over en behoudt de data", async () => {
    await runMigrations();
    readDatabase((db) =>
      db.exec(
        "INSERT INTO users (username, password_hash) VALUES ('keep@example.test', 'test')",
      ),
    );

    await runMigrations();

    readDatabase((db) => {
      expect(appliedMigrationCount(db)).toBe(migrationFiles.length);
      expect(
        db.prepare("SELECT username FROM users ORDER BY id").all(),
      ).toEqual([
        { username: SUPERADMIN_EMAIL },
        { username: "keep@example.test" },
      ]);
    });
  });

  it("registreert een mislukte migratie niet als toegepast", async () => {
    vi.spyOn(fs, "readdirSync").mockReturnValueOnce(["missing.sql"] as never);
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(runMigrations()).rejects.toThrow("ENOENT");

    expect(readDatabase(appliedMigrationCount)).toBe(0);
  });

  it("kan na een mislukte run opnieuw alle migraties uitvoeren", async () => {
    vi.spyOn(fs, "readdirSync").mockReturnValueOnce(["missing.sql"] as never);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(runMigrations()).rejects.toThrow("ENOENT");

    await runMigrations();

    expect(readDatabase(appliedMigrationCount)).toBe(migrationFiles.length);
  });

  it.each([
    {
      file: "halfway.sql",
      failing:
        "CREATE TABLE halfway (id INTEGER); INSERT INTO missing DEFAULT VALUES;",
      fixed: "CREATE TABLE halfway (id INTEGER);",
    },
    {
      file: "halfway.js",
      failing: `export default (db) => {
        db.exec("CREATE TABLE halfway (id INTEGER)");
        db.exec("INSERT INTO missing DEFAULT VALUES");
      };`,
      fixed: `export default (db) => {
        db.exec("CREATE TABLE halfway (id INTEGER)");
      };`,
    },
  ])(
    "laat niets achter van $file als die halverwege mislukt",
    async ({ file, failing, fixed }) => {
      vi.spyOn(console, "error").mockImplementation(() => {});

      useOnlyMigration(`mislukt/${file}`, failing);
      await expect(runMigrations()).rejects.toThrow("no such table: missing");
      expect(readDatabase((db) => columnNames(db, "halfway"))).toEqual([]);

      // Na het verbeteren van de migratie lukt een nieuwe poging.
      useOnlyMigration(`verbeterd/${file}`, fixed);
      await runMigrations();
      expect(readDatabase((db) => columnNames(db, "halfway"))).toEqual(["id"]);
      expect(readDatabase(appliedMigrationCount)).toBe(1);
    },
  );

  it("weigert een async migratie, die buiten de transactie zou doorlopen", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    useOnlyMigration(
      "async.js",
      `export default async (db) => {
        db.exec("CREATE TABLE halfway (id INTEGER)");
      };`,
    );

    await expect(runMigrations()).rejects.toThrow("must not be async");

    expect(readDatabase((db) => columnNames(db, "halfway"))).toEqual([]);
    expect(readDatabase(appliedMigrationCount)).toBe(0);
  });

  it("behoudt reacties als een migratie de tabel issues herbouwt", async () => {
    await runMigrations();
    readDatabase((db) =>
      db.exec(`
        INSERT INTO categories (id, name, color) VALUES (1, 'Routes', '#0177A9');
        INSERT INTO issues (id, title, slug, description, geometry, category_id)
          VALUES (1, 'Brink', 'brink', 'tekst', '{}', 1);
        INSERT INTO comments (issue_id, body) VALUES (1, 'Reactie');
      `),
    );
    useOnlyMigration(
      "rebuild.sql",
      `CREATE TABLE issues_new AS SELECT * FROM issues;
       DROP TABLE issues;
       ALTER TABLE issues_new RENAME TO issues;`,
    );

    await runMigrations();

    expect(
      readDatabase((db) => db.prepare("SELECT body FROM comments").all()),
    ).toEqual([{ body: "Reactie" }]);
  });

  it("behoudt categorieën, hun onderwerpen en de toegang bij het hernoemen van legend", async () => {
    vi.spyOn(fs, "readdirSync").mockReturnValueOnce(
      migrationFiles.filter((file) => file < "0029") as never,
    );
    await runMigrations();
    readDatabase((db) =>
      db.exec(`
        INSERT INTO legend (id, name, color) VALUES (7, 'Routes', '#0177A9');
        INSERT INTO issues (id, title, slug, description, geometry, legend_id)
          VALUES (1, 'Brink', 'brink', 'tekst', '{}', 7);
        UPDATE admin_sections SET open_to_users = 0 WHERE section = 'legends';
      `),
    );

    await runMigrations();

    readDatabase((db) => {
      expect(
        db
          .prepare(
            "SELECT i.title, cat.name FROM issues i JOIN categories cat ON cat.id = i.category_id",
          )
          .all(),
      ).toEqual([{ title: "Brink", name: "Routes" }]);
      expect(
        db
          .prepare(
            "SELECT open_to_users FROM admin_sections WHERE section = 'categories'",
          )
          .get(),
      ).toEqual({ open_to_users: 0 });
      // Een gebruikte categorie blijft beschermd tegen verwijderen.
      expect(() => db.exec("DELETE FROM categories WHERE id = 7")).toThrow(
        "FOREIGN KEY constraint failed",
      );
    });
  });

  it("behoudt de tags van onderwerpen uit een database van vóór migratie 0017", async () => {
    vi.spyOn(fs, "readdirSync").mockReturnValueOnce(
      migrationFiles.filter((file) => file < "0017") as never,
    );
    await runMigrations();
    readDatabase((db) =>
      db.exec(`
        INSERT INTO legend (id, name, color) VALUES (1, 'Routes', '#0177A9');
        INSERT INTO issues (id, title, slug, description, geometry, legend_id)
          VALUES (1, 'Brink', 'brink', 'tekst', '{}', 1);
        INSERT INTO tags (tag) VALUES ('fiets'), ('bus');
        INSERT INTO issue_tags (issue_id, tag) VALUES (1, 'bus');
      `),
    );

    await runMigrations();

    expect(
      readDatabase((db) =>
        db
          .prepare(
            "SELECT it.issue_id, t.tag FROM issue_tags it JOIN tags t ON t.id = it.tag_id",
          )
          .all(),
      ),
    ).toEqual([{ issue_id: 1, tag: "bus" }]);
  });

  describe("databasebestand verkleinen", () => {
    /** Vrije pagina's: ruimte in het bestand die nergens meer voor dient. */
    const freePages = () =>
      readDatabase(
        (db) => db.prepare("PRAGMA freelist_count").get()!.freelist_count,
      );

    beforeEach(async () => {
      await runMigrations();
      // Een verwijderde tabel van 100 kB laat vrije pagina's achter.
      readDatabase((db) =>
        db.exec(
          "CREATE TABLE junk (data BLOB); INSERT INTO junk VALUES (zeroblob(100000)); DROP TABLE junk",
        ),
      );
    });

    it("gebeurt na een nieuwe migratie", async () => {
      useOnlyMigration("9999_new.sql", "CREATE TABLE added (id INTEGER)");

      await runMigrations();

      expect(freePages()).toBe(0);
    });

    it("gebeurt niet zonder nieuwe migratie", async () => {
      await runMigrations();

      expect(freePages()).toBeGreaterThan(0);
    });

    it("houdt het starten niet tegen als het mislukt", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      useOnlyMigration("9999_new.sql", "CREATE TABLE added (id INTEGER)");
      const exec = DatabaseSync.prototype.exec;
      vi.spyOn(DatabaseSync.prototype, "exec").mockImplementation(function (
        this: DatabaseSync,
        sql: string,
      ) {
        if (sql === "VACUUM") throw new Error("database or disk is full");
        return exec.call(this, sql);
      });

      await expect(runMigrations()).resolves.toBeUndefined();
    });
  });

  describe("bij het opstarten van de server", () => {
    /**
     * Start de plugins voor de migraties en het opruimen van foto's, zoals Nitro
     * dat doet. Mocks: de hooks van Nitro; ze voeren elke geregistreerde functie uit.
     */
    async function startPlugins() {
      const registered: { name: string; action: () => void }[] = [];
      const hooks = {
        hook: (name: string, action: () => void) =>
          registered.push({ name, action }),
        callHook: async (called: string) =>
          registered
            .filter(({ name }) => name === called)
            .forEach(({ action }) => action()),
      };
      vi.stubGlobal("defineNitroPlugin", <T>(plugin: T) => plugin);
      try {
        const cleanUpImages = (
          await import("../../server/plugins/clean-up-images")
        ).default;
        const runMigrations = (
          await import("../../server/plugins/run-migrations")
        ).default;
        cleanUpImages({ hooks } as never);
        await runMigrations({ hooks } as never);
      } finally {
        vi.unstubAllGlobals();
      }
    }

    it("worden alle migraties uitgevoerd", async () => {
      await startPlugins();

      expect(readDatabase(appliedMigrationCount)).toBe(migrationFiles.length);
    });

    it("worden daarna foto's opgeruimd die te lang ongebruikt zijn", async () => {
      await runMigrations();
      readDatabase((db) =>
        db.exec(
          "INSERT INTO images (hash, mime_type, data, unused_since) VALUES ('a', 'image/png', x'00', '2000-01-01T00:00:00.000Z')",
        ),
      );

      await startPlugins();

      expect(
        readDatabase((db) => db.prepare("SELECT hash FROM images").all()),
      ).toEqual([]);
    });
  });
});

describe("superadmin", () => {
  /** Een users-tabel zoals vóór de superadmin, met één bestaande admin. */
  function withExistingAdmin(
    use: (db: DatabaseSync) => void,
  ): Record<string, unknown>[] {
    return withMemoryDatabase((db) => {
      db.exec(
        `CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT,
           username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
           role TEXT NOT NULL DEFAULT 'user')`,
      );
      db.exec(
        "INSERT INTO users (username, password_hash, role) VALUES ('admin@example.test', 'hash', 'admin')",
      );
      use(db);
      return db
        .prepare("SELECT username, password_hash, role FROM users ORDER BY id")
        .all();
    });
  }

  async function addSuperadmin() {
    return (
      await import("../../server/database/migrations/0025_add_superadmin.js")
    ).default;
  }

  it("maakt de gebruiker uit NUXT_SUPERADMIN_EMAIL superadmin", async () => {
    const migrate = await addSuperadmin();

    const users = withExistingAdmin((db) =>
      migrate(db, { NUXT_SUPERADMIN_EMAIL: "admin@example.test" }),
    );

    expect(users).toEqual([
      {
        username: "admin@example.test",
        password_hash: "hash",
        role: "superadmin",
      },
    ]);
  });

  it("maakt een ontbrekende superadmin aan zonder bruikbaar wachtwoord", async () => {
    const migrate = await addSuperadmin();

    const users = withExistingAdmin((db) =>
      migrate(db, { NUXT_SUPERADMIN_EMAIL: SUPERADMIN_EMAIL }),
    );

    expect(users).toEqual([
      { username: "admin@example.test", password_hash: "hash", role: "admin" },
      { username: SUPERADMIN_EMAIL, password_hash: "!", role: "superadmin" },
    ]);
  });

  it.each([
    { value: undefined },
    { value: "" },
    { value: "<e-mailadres van de superadmin>" },
  ])(
    "stopt met een fout die NUXT_SUPERADMIN_EMAIL noemt als die $value is",
    async ({ value }) => {
      const migrate = await addSuperadmin();

      expect(() =>
        withExistingAdmin((db) =>
          migrate(db, { NUXT_SUPERADMIN_EMAIL: value }),
        ),
      ).toThrow("NUXT_SUPERADMIN_EMAIL");
    },
  );

  it("laat de runner stoppen zonder NUXT_SUPERADMIN_EMAIL", async () => {
    vi.stubEnv("NUXT_SUPERADMIN_EMAIL", undefined);
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(runMigrations()).rejects.toThrow("NUXT_SUPERADMIN_EMAIL");

    // De runner stopt bij deze migratie: alleen de eerdere zijn toegepast.
    const earlier = migrationFiles.filter((file) => file < "0025").length;
    expect(readDatabase(appliedMigrationCount)).toBe(earlier);
  });
});

describe("siteteksten", () => {
  it("behoudt de teksten, maar niet een verwijzing naar een verdwenen gebruiker", async () => {
    // Een database van vóór migratie 0027.
    vi.spyOn(fs, "readdirSync").mockReturnValueOnce(
      migrationFiles.filter((file) => file < "0027") as never,
    );
    await runMigrations();
    readDatabase((db) => {
      // Zoals na het verwijderen van een gebruiker met een extern programma.
      db.exec("PRAGMA foreign_keys = OFF");
      db.exec(`UPDATE text SET text = 'plek', updated_by_user_id = 1,
        created_at = '2025-01-01 10:00:00', updated_at = '2025-02-01 11:00:00'
        WHERE key = 'issue.singular'`);
      db.exec(
        "UPDATE text SET updated_by_user_id = 999 WHERE key = 'issue.plural'",
      );
    });
    const readTexts = () =>
      readDatabase((db) => db.prepare("SELECT * FROM text ORDER BY key").all());
    const before = readTexts();

    await runMigrations();

    expect(readTexts()).toEqual(
      before.map((row) =>
        row.key === "issue.plural" ? { ...row, updated_by_user_id: null } : row,
      ),
    );
  });
});

describe("aanvullen van bestaande reacties", () => {
  it("vult de doorzoekbare tekst zonder opmaak en fotodata", async () => {
    const { default: addCommentPlainText } =
      await import("../../server/database/migrations/0028_add_comment_plain_text.js");

    const rows = withMemoryDatabase((db) => {
      db.exec("CREATE TABLE comments (id INTEGER PRIMARY KEY, body TEXT)");
      const insert = db.prepare(
        "INSERT INTO comments (id, body) VALUES (?, ?)",
      );
      insert.run(
        1,
        '<p>Eerste</p><img src="data:image/png;base64,AAwegAAA"><p>regel</p>',
      );
      insert.run(2, '<img src="data:image/png;base64,AAwegAAA">');
      addCommentPlainText(db);
      return db.prepare("SELECT * FROM comments ORDER BY id").all();
    });

    expect(rows).toEqual([
      {
        id: 1,
        body: '<p>Eerste</p><img src="data:image/png;base64,AAwegAAA"><p>regel</p>',
        plain_text: "Eerste regel",
      },
      {
        id: 2,
        body: '<img src="data:image/png;base64,AAwegAAA">',
        plain_text: "",
      },
    ]);
  });
});

describe("foto's verplaatsen naar een eigen tabel", () => {
  // "hello" en "new" als base64; voor een gewone foto doet de inhoud er niet toe.
  const PHOTO = '<img src="data:image/png;base64,aGVsbG8=">';
  const OTHER_PHOTO = '<img src="data:image/png;base64,bmV3">';
  const address = (data: string) =>
    `/api/images/${createHash("sha256").update(data).digest("hex")}`;
  const streetView = (base64: string) =>
    `<div class="streetview-embed" data-lat="52"><img src="data:image/png;base64,${base64}" alt="Street View"></div>`;

  /**
   * Voert de migratie uit op onderwerp 1 en 2 en opmerking 1, met deze teksten.
   * De tabellen hebben alleen de kolommen die de migratie gebruikt.
   */
  async function migrate(texts: {
    issues: [string | null, string | null];
    comment?: string;
  }) {
    const { default: storeImages } =
      await import("../../server/database/migrations/0030_store_images.js");
    const db = new DatabaseSync(":memory:");
    try {
      db.exec(`
        CREATE TABLE issues (id INTEGER PRIMARY KEY, description TEXT, image_version TEXT);
        CREATE TABLE comments (id INTEGER PRIMARY KEY, body TEXT);
      `);
      const insertIssue = db.prepare(
        "INSERT INTO issues (description) VALUES (?)",
      );
      for (const description of texts.issues) insertIssue.run(description);
      db.prepare("INSERT INTO comments (body) VALUES (?)").run(
        texts.comment ?? "",
      );
      storeImages(db);
      const all = (sql: string) => db.prepare(sql).all();
      return {
        issues: all(
          "SELECT description, image_version FROM issues ORDER BY id",
        ),
        comments: all("SELECT body FROM comments"),
        images: all("SELECT data, source FROM images") as {
          data: Uint8Array;
          source: string | null;
        }[],
        links: all("SELECT * FROM issue_images ORDER BY issue_id"),
      };
    } finally {
      db.close();
    }
  }

  it("zet het adres in de tekst en bewaart de foto ongewijzigd", async () => {
    const { issues, images } = await migrate({
      issues: [`<p>Voor</p>${PHOTO}<p>Na</p>`, null],
    });

    expect(issues[0]!.description).toBe(
      `<p>Voor</p><img src="${address("hello")}"><p>Na</p>`,
    );
    expect(images.map(({ data }) => Buffer.from(data).toString())).toEqual([
      "hello",
    ]);
  });

  it("gebruikt de hash van de eerste foto als afbeeldingsversie", async () => {
    const { issues } = await migrate({ issues: [PHOTO + OTHER_PHOTO, null] });

    expect(`/api/images/${issues[0]!.image_version}`).toBe(address("hello"));
  });

  it("bewaart dezelfde foto van twee onderwerpen één keer", async () => {
    const { images, links } = await migrate({ issues: [PHOTO, PHOTO] });

    expect(images).toHaveLength(1);
    expect(links.map(({ issue_id }) => issue_id)).toEqual([1, 2]);
  });

  it("zet ook de foto's uit opmerkingen om", async () => {
    const { comments } = await migrate({
      issues: [null, null],
      comment: PHOTO,
    });

    expect(comments).toEqual([{ body: `<img src="${address("hello")}">` }]);
  });

  it("onthoudt welke foto uit Street View komt en behoudt het blok", async () => {
    const { issues, images } = await migrate({
      issues: [streetView("aGVsbG8="), OTHER_PHOTO],
    });

    expect(issues[0]!.description).toBe(
      `<div class="streetview-embed" data-lat="52"><img src="${address("hello")}" alt="Street View"></div>`,
    );
    expect(
      images.map(({ data, source }) => [Buffer.from(data).toString(), source]),
    ).toEqual([
      ["hello", "streetview"],
      ["new", null],
    ]);
  });

  it("herkent Street View ook als dezelfde foto eerder los in een tekst staat", async () => {
    const { images } = await migrate({
      issues: [PHOTO, streetView("aGVsbG8=")],
    });

    expect(images.map(({ source }) => source)).toEqual(["streetview"]);
  });

  // Anders zou een typefout een Street View-foto zonder vermelding tonen.
  it("weigert een onbekende bron", async () => {
    await runMigrations();

    expect(() =>
      readDatabase((db) =>
        db.exec(
          "INSERT INTO images (hash, mime_type, data, source) VALUES ('a', 'image/png', x'00', 'street-view')",
        ),
      ),
    ).toThrow("CHECK constraint failed");
  });
});

describe("aanvullen van bestaande issues", () => {
  it("vult de doorzoekbare tekst uit de beschrijving, zonder scripts", async () => {
    const { default: populatePlainText } =
      await import("../../server/database/migrations/0014_populate_plain_text.js");

    const rows = withMemoryDatabase((db) => {
      db.exec(
        "CREATE TABLE issues (id INTEGER PRIMARY KEY, description TEXT, plain_text TEXT)",
      );
      const insert = db.prepare(
        "INSERT INTO issues (id, description) VALUES (?, ?)",
      );
      insert.run(1, "<p>First</p><script>unsafe()</script><p>Second</p>");
      insert.run(2, "");
      insert.run(3, null);
      populatePlainText(db);
      return db.prepare("SELECT id, plain_text FROM issues ORDER BY id").all();
    });

    // Een lege of ontbrekende beschrijving levert een lege tekst op.
    expect(rows).toEqual([
      { id: 1, plain_text: "First Second" },
      { id: 2, plain_text: "" },
      { id: 3, plain_text: "" },
    ]);
  });

  it("geeft elk issue een unieke slug op basis van de titel", async () => {
    const { default: addIssueSlugs } =
      await import("../../server/database/migrations/0016_add_issue_slugs.js");

    const rows = withMemoryDatabase((db) => {
      db.exec("CREATE TABLE issues (id INTEGER PRIMARY KEY, title TEXT)");
      db.exec(
        "INSERT INTO issues (id, title) VALUES (1, 'De Brink op slot'), (2, 'De Brink op slot'), (3, '123')",
      );
      addIssueSlugs(db);
      return db.prepare("SELECT id, slug FROM issues ORDER BY id").all();
    });

    // Een dubbele titel krijgt een volgnummer; een titel van alleen cijfers
    // krijgt het voorvoegsel "onderwerp-".
    expect(rows).toEqual([
      { id: 1, slug: "de-brink-op-slot" },
      { id: 2, slug: "de-brink-op-slot-2" },
      { id: 3, slug: "onderwerp-123" },
    ]);
  });

  it("geeft alleen issues met een ingesloten afbeelding een afbeeldingsversie", async () => {
    const { default: addIssueImageVersion } =
      await import("../../server/database/migrations/0021_add_issue_image_version.js");
    const withEmbeddedImages =
      '<p>Tekst</p><img src="data:image/png;base64,aGVsbG8="><img src="data:image/png;base64,bmV3">';

    const rows = withMemoryDatabase((db) => {
      db.exec("CREATE TABLE issues (id INTEGER PRIMARY KEY, description TEXT)");
      const insert = db.prepare(
        "INSERT INTO issues (id, description) VALUES (?, ?)",
      );
      insert.run(1, withEmbeddedImages);
      insert.run(2, '<p>Geen afbeelding</p><img src="https://img.test/a.png">');
      insert.run(3, null);
      addIssueImageVersion(db);
      return db
        .prepare("SELECT id, image_version FROM issues ORDER BY id")
        .all();
    });

    // De versie is de SHA-256-hash van de data-URL van de eerste afbeelding.
    const version = createHash("sha256")
      .update("data:image/png;base64,aGVsbG8=")
      .digest("hex");
    expect(rows).toEqual([
      { id: 1, image_version: version },
      { id: 2, image_version: null },
      { id: 3, image_version: null },
    ]);
  });

  it("hasht bestaande refresh- en resettokens, zodat ze geldig blijven", async () => {
    const { default: hashTokens } =
      await import("../../server/database/migrations/0024_hash_tokens.js");
    const sha256 = (token: string) =>
      createHash("sha256").update(token).digest("hex");

    const tokens = withMemoryDatabase((db) => {
      for (const table of ["refresh_tokens", "password_reset_tokens"]) {
        db.exec(`CREATE TABLE ${table} (id INTEGER PRIMARY KEY, token TEXT)`);
        db.prepare(`INSERT INTO ${table} (token) VALUES (?), (?)`).run(
          `${table}-a`,
          `${table}-b`,
        );
      }
      hashTokens(db);
      return {
        refresh: db.prepare("SELECT token FROM refresh_tokens").all(),
        reset: db.prepare("SELECT token FROM password_reset_tokens").all(),
      };
    });

    expect(tokens).toEqual({
      refresh: [
        { token: sha256("refresh_tokens-a") },
        { token: sha256("refresh_tokens-b") },
      ],
      reset: [
        { token: sha256("password_reset_tokens-a") },
        { token: sha256("password_reset_tokens-b") },
      ],
    });
  });
});
