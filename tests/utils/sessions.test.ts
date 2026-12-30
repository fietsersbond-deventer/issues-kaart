// Sessies: aanmaken, controleren en intrekken.
//
// Echt: server/utils/sessions en een SQLite-database in het geheugen. Per test worden
// alleen de tabellen users en refresh_tokens opnieuw aangemaakt, met één
// gebruiker "jan".
import { createHash } from "node:crypto";
import type { Peer } from "crossws";
import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.NUXT_DB_PATH = ":memory:";

const { getDb } = await import("../../server/utils/db");
const {
  createSession,
  extendSession,
  findSessionUser,
  revokeSession,
  revokeAllUserSessions,
} = await import("../../server/utils/sessions");
const { closePeer, openPeer } = await import("../../server/realtime/gateway");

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
    INSERT INTO users (id, username, name, role) VALUES (2, 'piet', 'Piet', 'user');
  `);
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("sessie aanmaken en controleren", () => {
  it("geeft een token uit dat bij de gebruiker hoort", () => {
    const token = createSession(USER_ID);

    expect(findSessionUser(token)).toEqual({
      id: USER_ID,
      username: "jan",
      name: "Jan",
      role: "admin",
    });
  });

  it("geeft de actuele rol en naam, niet die van het moment van inloggen", () => {
    const token = createSession(USER_ID);
    db.prepare(
      "UPDATE users SET role = 'user', name = 'Jansen' WHERE id = 1",
    ).run();

    expect(findSessionUser(token)).toMatchObject({
      name: "Jansen",
      role: "user",
    });
  });

  it("slaat het token alleen als SHA-256-hash op", () => {
    const token = createSession(USER_ID);

    const stored = db.prepare("SELECT token FROM refresh_tokens").get()!.token;
    expect(stored).toBe(createHash("sha256").update(token).digest("hex"));
  });

  it("ruimt verlopen sessies op als er een nieuwe wordt aangemaakt", () => {
    insertExpiredToken("old", ONE_DAY_MS);

    createSession(USER_ID);

    // Alleen de nieuwe sessie blijft over.
    expect(storedTokenCount()).toBe(1);
  });

  it("weigert een verlopen sessie", () => {
    insertExpiredToken(createHash("sha256").update("old").digest("hex"), 1000);

    expect(findSessionUser("old")).toBeUndefined();
  });

  it("weigert een onbekend token", () => {
    expect(findSessionUser("unknown")).toBeUndefined();
  });
});

describe("sessie verlengen", () => {
  function expiresInMs(token: string) {
    const row = db
      .prepare("SELECT expires_at FROM refresh_tokens WHERE token = ?")
      .get(createHash("sha256").update(token).digest("hex")) as {
      expires_at: string;
    };
    return Date.parse(row.expires_at) - Date.now();
  }
  function setExpiresInDays(token: string, days: number) {
    db.prepare("UPDATE refresh_tokens SET expires_at = ? WHERE token = ?").run(
      new Date(Date.now() + days * ONE_DAY_MS).toISOString(),
      createHash("sha256").update(token).digest("hex"),
    );
  }

  it("laat een sessie met meer dan de helft van haar termijn ongemoeid", () => {
    const token = createSession(USER_ID);
    setExpiresInDays(token, 4);

    expect(extendSession(token)).toBe(false);
    expect(expiresInMs(token)).toBeLessThan(4.1 * ONE_DAY_MS);
  });

  it("verlengt een sessie die over de helft is tot een volle termijn", () => {
    const token = createSession(USER_ID);
    setExpiresInDays(token, 3);

    expect(extendSession(token)).toBe(true);
    expect(expiresInMs(token)).toBeGreaterThan(6.9 * ONE_DAY_MS);
  });

  it("verlengt geen ingetrokken sessie", () => {
    const token = createSession(USER_ID);
    revokeSession(token);

    expect(extendSession(token)).toBe(false);
  });
});

describe("sessies intrekken", () => {
  it("trekt één sessie in en laat de andere van dezelfde gebruiker geldig", () => {
    const revoked = createSession(USER_ID);
    const kept = createSession(USER_ID);

    revokeSession(revoked);

    expect(findSessionUser(revoked)).toBeUndefined();
    expect(findSessionUser(kept)?.id).toBe(USER_ID);
  });

  it("trekt alle sessies van een gebruiker in, maar niet die van een ander", () => {
    const own = createSession(USER_ID);
    const other = createSession(2);

    revokeAllUserSessions(USER_ID);

    expect(findSessionUser(own)).toBeUndefined();
    expect(findSessionUser(other)?.id).toBe(2);
  });

  it("sluit daarbij de live verbindingen van die gebruiker", () => {
    const connect = (userId: number) => {
      const peer = { close: vi.fn(), send: vi.fn() } as unknown as Peer;
      openPeer(peer, { id: userId, username: "x", name: null, role: "user" });
      return peer;
    };
    const own = connect(USER_ID);
    const other = connect(2);

    revokeAllUserSessions(USER_ID);

    expect(own.close).toHaveBeenCalledOnce();
    expect(other.close).not.toHaveBeenCalled();
    closePeer(own);
    closePeer(other);
  });
});
