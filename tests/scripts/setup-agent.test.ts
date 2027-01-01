// Tests voor de lokale omgeving van agents (scripts/setup-agent.mjs en het
// script `pnpm start`). Elke test werkt in een eigen tijdelijke map die een
// checkout van het project voorstelt, met daarin een kopie van .env.example.
// Bestanden, SQLite en het starten van processen zijn echt; de "server" is
// een klein script dat opschrijft in welke map en met welke database het draait.
import {
  mkdtempSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import {
  configureEnvironment,
  provisionAccount,
} from "../../scripts/setup-agent.mjs";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

/** Het account dat setup-agent aanmaakt. */
const AGENT_USERNAME = "agent@example.test";

/** Een geheim van 32 willekeurige bytes, als hexadecimale tekst. */
const APP_SECRET_LENGTH = 64;

const START_TIMEOUT_MS = 30_000;

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

const checkouts: string[] = [];

/** Een lege tijdelijke checkout met alleen .env.example. */
function createCheckout() {
  // De spatie in de naam controleert dat paden met spaties werken.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "agent setup-")));
  checkouts.push(root);
  writeFileSync(join(root, ".env.example"), readFileSync(".env.example"));
  return root;
}

const readText = (path: string) => readFileSync(path, "utf8");

afterEach(() => {
  for (const root of checkouts.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// Tests: pnpm start
// ---------------------------------------------------------------------------

describe("pnpm start", () => {
  /**
   * Een checkout met het echte start-script uit package.json, een .env met
   * NUXT_DB_PATH=development.sqlite3 en een mock-server die zijn werkmap en
   * database in startup.json schrijft.
   */
  function createBuiltCheckout() {
    const root = createCheckout();
    const { scripts, packageManager } = JSON.parse(readText("package.json"));
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({ packageManager, scripts: { start: scripts.start } }),
    );
    writeFileSync(join(root, ".env"), "NUXT_DB_PATH=development.sqlite3\n");
    mkdirSync(join(root, ".output/server"), { recursive: true });
    writeFileSync(
      join(root, ".output/server/index.mjs"),
      `
      import { writeFileSync } from 'node:fs';
      writeFileSync('startup.json', JSON.stringify({
        cwd: process.cwd(),
        dbPath: process.env.NUXT_DB_PATH,
      }));
    `,
    );
    return root;
  }

  /** Start de server met `dbPath` als NUXT_DB_PATH in de omgeving (of zonder). */
  function start(root: string, dbPath?: string) {
    const environment = { ...process.env };
    delete environment.NUXT_DB_PATH;
    if (dbPath) environment.NUXT_DB_PATH = dbPath;
    const result = spawnSync("pnpm", ["start"], {
      cwd: root,
      env: environment,
      encoding: "utf8",
      timeout: START_TIMEOUT_MS,
    });
    expect(result.status, result.stderr).toBe(0);
    return JSON.parse(readText(join(root, "startup.json")));
  }

  it("start de server vanuit de projectmap met de database uit .env", () => {
    const root = createBuiltCheckout();
    expect(start(root)).toEqual({ cwd: root, dbPath: "development.sqlite3" });
  });

  it("geeft een NUXT_DB_PATH uit de omgeving voorrang boven .env", () => {
    const root = createBuiltCheckout();
    expect(start(root, "/external/runtime.sqlite3").dbPath).toBe(
      "/external/runtime.sqlite3",
    );
  });
});

// ---------------------------------------------------------------------------
// Tests: configureEnvironment
// ---------------------------------------------------------------------------

describe("configureEnvironment", () => {
  it("zet de database in .data van de checkout", () => {
    const root = createCheckout();
    expect(configureEnvironment(root).NUXT_DB_PATH).toBe(
      join(root, ".data/development.sqlite3"),
    );
  });

  it("maakt een lokale superadmin", () => {
    const root = createCheckout();
    expect(configureEnvironment(root).NUXT_SUPERADMIN_EMAIL).toBe(
      "superadmin@example.test",
    );
  });

  it("maakt een willekeurig app-geheim aan", () => {
    const root = createCheckout();
    expect(configureEnvironment(root).NUXT_APP_SECRET).toHaveLength(
      APP_SECRET_LENGTH,
    );
  });

  it("laat een bestaande .env ongewijzigd bij een tweede keer", () => {
    const root = createCheckout();
    const environment = configureEnvironment(root);
    const original = readText(join(root, ".env"));
    expect(configureEnvironment(root)).toEqual(environment);
    expect(readText(join(root, ".env"))).toBe(original);
  });

  it("weigert een ongeldig app-geheim zonder .env te vervangen", () => {
    const root = createCheckout();
    const invalidEnv = "NUXT_APP_SECRET=placeholder\n";
    writeFileSync(join(root, ".env"), invalidEnv);
    expect(() => configureEnvironment(root)).toThrow("NUXT_APP_SECRET");
    expect(readText(join(root, ".env"))).toBe(invalidEnv);
  });

  it("weigert een database buiten .data van de checkout", () => {
    const root = createCheckout();
    configureEnvironment(root);
    const envPath = join(root, ".env");
    writeFileSync(
      envPath,
      readText(envPath).replace(
        join(root, ".data/development.sqlite3"),
        "/tmp/external.sqlite3",
      ),
    );
    expect(() => configureEnvironment(root)).toThrow("absolute file path");
  });

  it("accepteert een databasepad via een symbolische link naar de checkout", () => {
    // Zoals ~/sources -> /opt/sources: hetzelfde bestand, een ander pad.
    const root = createCheckout();
    configureEnvironment(root);
    const link = `${root}-link`;
    symlinkSync(root, link);
    const envPath = join(root, ".env");
    writeFileSync(
      envPath,
      readText(envPath).replace(
        join(root, ".data/development.sqlite3"),
        join(link, ".data/development.sqlite3"),
      ),
    );
    expect(configureEnvironment(root).NUXT_DB_PATH).toBe(
      join(link, ".data/development.sqlite3"),
    );
  });

  it("weigert een .data die een symbolische link is", () => {
    const root = createCheckout();
    mkdirSync(join(root, "outside"));
    symlinkSync(join(root, "outside"), join(root, ".data"));
    expect(() => configureEnvironment(root)).toThrow("symlink");
  });
});

// ---------------------------------------------------------------------------
// Tests: provisionAccount
// ---------------------------------------------------------------------------

describe("provisionAccount", () => {
  let db: DatabaseSync;
  let credentialsPath: string;

  /** Een database met één bestaande gebruiker 'existing'. */
  function setup() {
    credentialsPath = join(createCheckout(), "local-login.json");
    db = new DatabaseSync(":memory:");
    db.exec(
      "CREATE TABLE users (username TEXT UNIQUE, name TEXT, role TEXT, password_hash TEXT)",
    );
    db.exec(
      "INSERT INTO users VALUES ('existing', 'Existing', 'user', 'unchanged')",
    );
  }

  const user = (username: string) =>
    db
      .prepare("SELECT role, password_hash FROM users WHERE username = ?")
      .get(username);
  const userCount = () =>
    db.prepare("SELECT count(*) AS count FROM users").get()?.count;

  afterEach(() => db.close());

  it("maakt een beheerder aan en schrijft de inloggegevens weg", () => {
    setup();
    provisionAccount(db, credentialsPath);
    expect(user(AGENT_USERNAME)?.role).toBe("admin");
    expect(JSON.parse(readText(credentialsPath)).username).toBe(AGENT_USERNAME);
  });

  it("laat account en inloggegevens ongewijzigd bij een tweede keer", () => {
    setup();
    provisionAccount(db, credentialsPath);
    const original = readText(credentialsPath);
    provisionAccount(db, credentialsPath);
    expect(readText(credentialsPath)).toBe(original);
    expect(userCount()).toBe(2);
  });

  it("laat andere gebruikers ongemoeid", () => {
    setup();
    provisionAccount(db, credentialsPath);
    expect(user("existing")?.password_hash).toBe("unchanged");
  });

  it("weigert als het wachtwoord in de inloggegevens niet klopt", () => {
    setup();
    provisionAccount(db, credentialsPath);
    writeFileSync(
      credentialsPath,
      JSON.stringify({ username: AGENT_USERNAME, password: "wrong" }),
    );
    expect(() => provisionAccount(db, credentialsPath)).toThrow("do not match");
  });

  it("verandert geen wachtwoord als het account bestaat maar de inloggegevens ontbreken", () => {
    setup();
    provisionAccount(db, credentialsPath);
    const passwordHash = user(AGENT_USERNAME)?.password_hash;
    rmSync(credentialsPath);
    expect(() => provisionAccount(db, credentialsPath)).toThrow(
      "without credentials",
    );
    expect(user(AGENT_USERNAME)?.password_hash).toBe(passwordHash);
  });
});
