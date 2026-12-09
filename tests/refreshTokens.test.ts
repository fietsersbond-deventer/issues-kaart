// Refresh tokens: uitgeven, controleren en roteren.
//
// Echt: tokenUtils en een SQLite-database in het geheugen. Per test worden
// alleen de tabellen users en refresh_tokens opnieuw aangemaakt, met één
// gebruiker "jan".
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

process.env.NUXT_DB_PATH = ":memory:";

const { getDb } = await import("../server/utils/db");
const { generateRefreshToken, verifyRefreshToken, rotateRefreshToken } =
  await import("../server/utils/tokenUtils");

const db = getDb();

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const USER_ID = 1;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

function storedTokenCount() {
  return (
    db.prepare("SELECT COUNT(*) AS c FROM refresh_tokens").get() as {
      c: number;
    }
  ).c;
}

/** Slaat een token op dat het opgegeven aantal milliseconden geleden verliep. */
function insertExpiredToken(token: string, expiredAgoMs: number) {
  const expiresAt = new Date(Date.now() - expiredAgoMs).toISOString();
  db.prepare(
    "INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES (?, ?, ?)",
  ).run(USER_ID, token, expiresAt);
}

/** Laat elke nieuwe rij in refresh_tokens mislukken. */
function makeTokenInsertsFail() {
  db.exec(
    "CREATE TRIGGER fail_insert BEFORE INSERT ON refresh_tokens BEGIN SELECT RAISE(ABORT, 'boom'); END",
  );
}

beforeEach(() => {
  db.exec(`
    DROP TABLE IF EXISTS refresh_tokens;
    DROP TABLE IF EXISTS users;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL,
      name TEXT,
      role TEXT NOT NULL DEFAULT 'user'
    );
    CREATE TABLE refresh_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token TEXT NOT NULL UNIQUE,
      expires_at DATETIME NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO users (id, username, name, role) VALUES (1, 'jan', 'Jan', 'admin');
  `);
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("refresh token uitgeven en controleren", () => {
  it("geeft een token uit dat bij de gebruiker hoort", () => {
    const token = generateRefreshToken(USER_ID);

    expect(verifyRefreshToken(token).id).toBe(USER_ID);
  });

  it("slaat het token alleen als SHA-256-hash op", () => {
    const token = generateRefreshToken(USER_ID);

    const stored = db.prepare("SELECT token FROM refresh_tokens").get()!.token;
    expect(stored).toBe(createHash("sha256").update(token).digest("hex"));
  });

  it("ruimt verlopen tokens op als er een nieuw token wordt uitgegeven", () => {
    insertExpiredToken("old", ONE_DAY_MS);

    generateRefreshToken(USER_ID);

    // Alleen het nieuwe token blijft over.
    expect(storedTokenCount()).toBe(1);
  });

  it("weigert een verlopen token", () => {
    insertExpiredToken("old", 1000);

    expect(() => verifyRefreshToken("old")).toThrow();
  });
});

describe("refresh token roteren", () => {
  it("geeft de gebruiker en een nieuw, geldig token terug", () => {
    const token = generateRefreshToken(USER_ID);

    const { user, refreshToken } = rotateRefreshToken(token);

    expect(user.username).toBe("jan");
    expect(refreshToken).not.toBe(token);
    expect(verifyRefreshToken(refreshToken).id).toBe(USER_ID);
  });

  it("trekt het oude token in", () => {
    const token = generateRefreshToken(USER_ID);

    rotateRefreshToken(token);

    expect(() => verifyRefreshToken(token)).toThrow();
    expect(storedTokenCount()).toBe(1);
  });

  it("weigert een tweede rotatie met hetzelfde token", () => {
    const token = generateRefreshToken(USER_ID);
    rotateRefreshToken(token);

    expect(() => rotateRefreshToken(token)).toThrow();
    expect(storedTokenCount()).toBe(1);
  });

  it("laat het oude token geldig als het uitgeven van een nieuw token mislukt", () => {
    const token = generateRefreshToken(USER_ID);
    makeTokenInsertsFail();

    expect(() => rotateRefreshToken(token)).toThrow();
    db.exec("DROP TRIGGER fail_insert");

    expect(verifyRefreshToken(token).id).toBe(USER_ID);
    expect(storedTokenCount()).toBe(1);
  });
});
