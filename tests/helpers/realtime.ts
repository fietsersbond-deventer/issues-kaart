// Gedeelde opzet voor de gateways van de websocketserver.
//
// Echt: de gateways voor locks en aanwezigheid, de peergroepen en een gemigreerde
// in-memory database. Mocks: de websocketverbindingen. Een mock-peer heeft alleen
// een naam en vangt de verstuurde berichten op in `send`. De klok is gemockt, zodat
// time-outs zonder wachten verlopen.
//
// Een testbestand roept setupRealtime() aan en laat getDb zelf met vi.mock de
// `context.db` van deze helper teruggeven.
import type { DatabaseSync } from "node:sqlite";
import type { Peer } from "crossws";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { admin, member, migratedDatabase, seed } from "./server";
import type { User } from "../../server/database/schema";
import { addPeer, removePeer } from "../../server/realtime/peers";

export const context = {} as {
  db: DatabaseSync;
  locks: typeof import("../../server/realtime/locks.gateway");
  presence: typeof import("../../server/realtime/presence.gateway");
};

/** Een lock vervalt na 15 minuten zonder activiteit. */
export const LOCK_IDLE_TIMEOUT_MS = 15 * 60_000;
/** De server controleert elke minuut op verlopen locks. */
export const LOCK_CHECK_INTERVAL_MS = 60_000;
/** Na het sluiten van een verbinding wacht de server even op een herverbinding. */
export const LOCK_CLEANUP_DELAY_MS = 500;
export const PRESENCE_CLEANUP_DELAY_MS = 1000;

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
export const peerA = fakePeer("a");
export const peerB = fakePeer("b");
export const usersByPeer: Record<string, User> = {
  a: verifiedUser(admin),
  b: verifiedUser(member),
};

export const asPeer = (peer: FakePeer) => peer as unknown as Peer;

/** Stuurt een lockbericht namens de ingelogde gebruiker van deze peer. */
export function sendLockMessage(peer: FakePeer, message: unknown) {
  return context.locks.handleLockMessage(
    asPeer(peer),
    message,
    usersByPeer[peer.toString()],
  );
}

export function lockIssue(peer: FakePeer, issueId: number) {
  return sendLockMessage(peer, { type: "lockIssue", payload: { issueId } });
}

export function unlockIssue(peer: FakePeer, issueId: number) {
  return sendLockMessage(peer, { type: "unlockIssue", payload: { issueId } });
}

/** Het laatste bericht dat deze peer heeft ontvangen. */
export function lastMessage(peer: FakePeer) {
  return JSON.parse(peer.send.mock.calls.at(-1)![0]);
}

/** De locks zoals deze peer ze het laatst ontving, als issue-id → peer-id. */
export function lockOwnersSeenBy(peer: FakePeer) {
  const status = lastMessage(peer).payload as Record<string, { peer: string }>;
  return Object.fromEntries(
    Object.entries(status).map(([issueId, lock]) => [issueId, lock.peer]),
  );
}

/** De peer-id's van de online gebruikers zoals deze peer ze het laatst ontving. */
export function onlinePeersSeenBy(peer: FakePeer) {
  return (lastMessage(peer).payload as { peerId: string }[]).map(
    (user) => user.peerId,
  );
}

/** Sluit de verbinding van een peer en laat de opruimtijd verstrijken. */
export function disconnect(peer: FakePeer) {
  removePeer(asPeer(peer));
  context.locks.cleanupLockForPeer(asPeer(peer));
  context.presence.cleanupPresenceForPeer(asPeer(peer));
  vi.advanceTimersByTime(PRESENCE_CLEANUP_DELAY_MS);
}

/** Zet voor elke test in dit bestand de database en twee peers klaar. */
export function setupRealtime() {
  beforeAll(() => vi.useFakeTimers());
  afterAll(() => vi.useRealTimers());

  beforeEach(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    context.db = await migratedDatabase();
    seed(context.db);
    context.locks = await import("../../server/realtime/locks.gateway");
    context.presence = await import("../../server/realtime/presence.gateway");
    addPeer(asPeer(peerA), "users");
    addPeer(asPeer(peerB), "users");
    peerA.send.mockClear();
    peerB.send.mockClear();
  });

  afterEach(() => {
    // De gateways bewaren hun state per module; ruim alles op voor de volgende test.
    disconnect(peerA);
    disconnect(peerB);
    context.db.close();
    vi.restoreAllMocks();
  });
}
