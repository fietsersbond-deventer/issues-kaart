// Bewerkingslocks en aanwezigheid (wie is online) op de websocketserver.
//
// Echt: de gateways voor locks en aanwezigheid, de peergroepen en een
// gemigreerde in-memory database. Nep: de websocketverbindingen. Een nep-peer
// heeft alleen een naam en vangt de verstuurde berichten op in `send`.
// De klok is nep, zodat time-outs zonder wachten verlopen.
import type { DatabaseSync } from "node:sqlite";
import type { Peer } from "crossws";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { admin, member, migratedDatabase, seed } from "./helpers/server";
import type { User } from "../server/database/schema";
import { addPeer, removePeer } from "../server/realtime/peers";

let db: DatabaseSync;
vi.mock("../server/utils/db", () => ({ getDb: () => db }));

let locks: typeof import("../server/realtime/locks.gateway");
let presence: typeof import("../server/realtime/presence.gateway");

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

/** Een lock vervalt na 15 minuten zonder activiteit. */
const LOCK_IDLE_TIMEOUT_MS = 15 * 60_000;
/** De server controleert elke minuut op verlopen locks. */
const LOCK_CHECK_INTERVAL_MS = 60_000;
/** Na het sluiten van een verbinding wacht de server even op een herverbinding. */
const LOCK_CLEANUP_DELAY_MS = 500;
const PRESENCE_CLEANUP_DELAY_MS = 1000;

type FakePeer = ReturnType<typeof fakePeer>;

function fakePeer(id: string) {
  return {
    toString: () => id,
    send: vi.fn(),
    close: vi.fn(),
    request: { url: "http://localhost/ws", headers: new Headers() },
  };
}

/** Een gebruiker zoals de server die bij het openen van de verbinding verifieert. */
function verifiedUser(value: typeof admin) {
  return {
    ...value,
    password_hash: "not-public",
    created_at: new Date(),
  } as User;
}

// Peer "a" is ingelogd als beheerder, peer "b" als gewone gebruiker.
const peerA = fakePeer("a");
const peerB = fakePeer("b");
const usersByPeer: Record<string, User> = {
  a: verifiedUser(admin),
  b: verifiedUser(member),
};

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

const asPeer = (peer: FakePeer) => peer as unknown as Peer;

/** Stuurt een lockbericht namens de ingelogde gebruiker van deze peer. */
function sendLockMessage(peer: FakePeer, message: unknown) {
  return locks.handleLockMessage(
    asPeer(peer),
    message,
    usersByPeer[peer.toString()],
  );
}

function lockIssue(peer: FakePeer, issueId: number) {
  return sendLockMessage(peer, { type: "lockIssue", payload: { issueId } });
}

function unlockIssue(peer: FakePeer, issueId: number) {
  return sendLockMessage(peer, { type: "unlockIssue", payload: { issueId } });
}

/** Het laatste bericht dat deze peer heeft ontvangen. */
function lastMessage(peer: FakePeer) {
  return JSON.parse(peer.send.mock.calls.at(-1)![0]);
}

/** De locks zoals deze peer ze het laatst ontving, als issue-id → peer-id. */
function lockOwnersSeenBy(peer: FakePeer) {
  const status = lastMessage(peer).payload as Record<string, { peer: string }>;
  return Object.fromEntries(
    Object.entries(status).map(([issueId, lock]) => [issueId, lock.peer]),
  );
}

/** De peer-id's van de online gebruikers zoals deze peer ze het laatst ontving. */
function onlinePeersSeenBy(peer: FakePeer) {
  return (lastMessage(peer).payload as { peerId: string }[]).map(
    (user) => user.peerId,
  );
}

/** Sluit de verbinding van een peer en laat de opruimtijd verstrijken. */
function disconnect(peer: FakePeer) {
  removePeer(asPeer(peer));
  locks.cleanupLockForPeer(asPeer(peer));
  presence.cleanupPresenceForPeer(asPeer(peer));
  vi.advanceTimersByTime(PRESENCE_CLEANUP_DELAY_MS);
}

beforeAll(() => vi.useFakeTimers());
afterAll(() => vi.useRealTimers());

beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = await migratedDatabase();
  seed(db);
  locks = await import("../server/realtime/locks.gateway");
  presence = await import("../server/realtime/presence.gateway");
  addPeer(asPeer(peerA), "users");
  addPeer(asPeer(peerB), "users");
  peerA.send.mockClear();
  peerB.send.mockClear();
});

afterEach(() => {
  // De gateways bewaren hun toestand per module; ruim alles op voor de volgende test.
  disconnect(peerA);
  disconnect(peerB);
  db.close();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("bewerkingslocks", () => {
  it("stuurt een nieuwe peer alleen zelf de huidige locks", () => {
    locks.initializeLockForPeer(asPeer(peerA));

    expect(lastMessage(peerA)).toEqual({ type: "editing-status", payload: {} });
    expect(peerB.send).not.toHaveBeenCalled();
  });

  it("neemt de naam van de lockhouder uit de geverifieerde sessie, niet uit het bericht", () => {
    sendLockMessage(peerA, {
      type: "lockIssue",
      payload: { issueId: 1, username: "forged" },
    });

    expect(lastMessage(peerA).payload[1]).toMatchObject({
      username: admin.username,
      displayName: admin.name,
      peer: "a",
    });
  });

  it("laat elke ingelogde gebruiker een nieuwe lock zien", () => {
    expect(lockIssue(peerA, 1)).toBe(true);

    expect(lockOwnersSeenBy(peerA)).toEqual({ 1: "a" });
    expect(lockOwnersSeenBy(peerB)).toEqual({ 1: "a" });
  });

  it("accepteert ook een issue-id buiten de payload (oud berichtformaat)", () => {
    expect(sendLockMessage(peerA, { type: "lockIssue", issueId: 1 })).toBe(
      true,
    );

    expect(lockOwnersSeenBy(peerA)).toEqual({ 1: "a" });
  });

  it("geeft een lock vrij als de houder het issue ontgrendelt", () => {
    lockIssue(peerA, 1);

    expect(unlockIssue(peerA, 1)).toBe(true);

    expect(lockOwnersSeenBy(peerB)).toEqual({});
  });

  it.each([{ type: "lockIssue" }, { type: "unlockIssue" }])(
    "weigert $type door een andere peer en stuurt die de bestaande lock",
    ({ type }) => {
      lockIssue(peerA, 1);

      expect(sendLockMessage(peerB, { type, payload: { issueId: 1 } })).toBe(
        false,
      );

      expect(lockOwnersSeenBy(peerB)).toEqual({ 1: "a" });
    },
  );

  it.each([
    {
      type: "lockIssue",
      message: { type: "lockIssue", payload: { issueId: 1 } },
    },
    { type: "clearMyLocks", message: { type: "clearMyLocks" } },
  ])(
    "weigert $type van een bezoeker zonder geverifieerde gebruiker",
    ({ message }) => {
      expect(locks.handleLockMessage(asPeer(peerA), message, undefined)).toBe(
        false,
      );
    },
  );

  it("weigert een lockbericht zonder issue-id", () => {
    expect(sendLockMessage(peerB, { type: "lockIssue" })).toBe(false);
  });

  it("laat berichten van een ander onderwerp liggen voor een andere gateway", () => {
    expect(sendLockMessage(peerB, { type: "unknown" })).toBe(false);
  });

  it("verwijdert bij clearMyLocks alleen de locks van de eigen peer", () => {
    lockIssue(peerA, 1);
    lockIssue(peerB, 2);

    expect(sendLockMessage(peerA, { type: "clearMyLocks" })).toBe(true);

    expect(lockOwnersSeenBy(peerA)).toEqual({ 2: "b" });
  });

  it("accepteert clearMyLocks ook als de peer geen locks heeft", () => {
    expect(sendLockMessage(peerA, { type: "clearMyLocks" })).toBe(true);
  });

  it("geeft de locks van een peer vrij kort nadat de verbinding sluit", () => {
    lockIssue(peerB, 2);
    removePeer(asPeer(peerB));

    locks.cleanupLockForPeer(asPeer(peerB));
    vi.advanceTimersByTime(LOCK_CLEANUP_DELAY_MS);

    expect(lockOwnersSeenBy(peerA)).toEqual({});
  });

  it("laat een andere peer een lock overnemen die langer dan 15 minuten stil is", () => {
    lockIssue(peerA, 3);
    vi.advanceTimersByTime(LOCK_IDLE_TIMEOUT_MS + 1);

    expect(lockIssue(peerB, 3)).toBe(true);

    expect(lockOwnersSeenBy(peerB)).toEqual({ 3: "b" });
  });

  it("ruimt stille locks periodiek op en meldt dat aan iedereen", () => {
    lockIssue(peerA, 3);
    peerB.send.mockClear();

    // De controle die na de time-out valt, ruimt de lock op.
    vi.advanceTimersByTime(LOCK_IDLE_TIMEOUT_MS + LOCK_CHECK_INTERVAL_MS);

    expect(lastMessage(peerB)).toEqual({ type: "editing-status", payload: {} });
  });
});

describe("aanwezigheid", () => {
  it("meldt een ingelogde gebruiker als online zodra die verbindt", () => {
    presence.initializePresenceForPeer(asPeer(peerA), usersByPeer.a!);

    expect(lastMessage(peerA).payload).toEqual([
      expect.objectContaining({
        peerId: "a",
        userId: admin.id,
        username: admin.username,
      }),
    ]);
  });

  it("deelt geen wachtwoordhash in de lijst met online gebruikers", () => {
    presence.initializePresenceForPeer(asPeer(peerA), usersByPeer.a!);

    expect(lastMessage(peerA).payload[0]).not.toHaveProperty("password_hash");
  });

  it("stuurt de bijgewerkte lijst naar alle ingelogde gebruikers", () => {
    presence.initializePresenceForPeer(asPeer(peerA), usersByPeer.a!);
    presence.initializePresenceForPeer(asPeer(peerB), usersByPeer.b!);

    expect(onlinePeersSeenBy(peerA)).toEqual(["a", "b"]);
    expect(onlinePeersSeenBy(peerB)).toEqual(["a", "b"]);
  });

  it("haalt een gebruiker kort na het verbreken van de verbinding uit de lijst", () => {
    presence.initializePresenceForPeer(asPeer(peerA), usersByPeer.a!);
    presence.initializePresenceForPeer(asPeer(peerB), usersByPeer.b!);

    disconnect(peerB);

    expect(onlinePeersSeenBy(peerA)).toEqual(["a"]);
  });

  it("negeert het opruimen van een peer die niet online was", () => {
    presence.cleanupPresenceForPeer(asPeer(peerB));
    vi.advanceTimersByTime(PRESENCE_CLEANUP_DELAY_MS);

    expect(peerA.send).not.toHaveBeenCalled();
  });
});
