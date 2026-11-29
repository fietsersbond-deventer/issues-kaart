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
function peer(id: string) {
  return {
    toString: () => id,
    send: vi.fn(),
    close: vi.fn(),
    request: { url: "http://localhost/ws", headers: new Headers() },
  };
}
const a = peer("a"),
  b = peer("b");
const asPeer = (p: ReturnType<typeof peer>) => p as unknown as Peer;
const user = (value = admin) =>
  ({ ...value, password_hash: "not-public", created_at: new Date() }) as User;
// The verified users of the test peers, as the gateway would pass them.
const users: Record<string, User> = { a: user(), b: user(member) };
const lockMessage = (p: ReturnType<typeof peer>, data: unknown) =>
  locks.handleLockMessage(asPeer(p), data, users[p.toString()]);
const lastMessage = (p: ReturnType<typeof peer>) =>
  JSON.parse(p.send.mock.calls.at(-1)![0]);
beforeAll(() => vi.useFakeTimers());
afterAll(() => vi.useRealTimers());
beforeEach(async () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = await migratedDatabase();
  seed(db);
  locks = await import("../server/realtime/locks.gateway");
  presence = await import("../server/realtime/presence.gateway");
  addPeer(asPeer(a), "users");
  addPeer(asPeer(b), "users");
  a.send.mockClear();
  b.send.mockClear();
});
afterEach(() => {
  locks.cleanupLockForPeer(asPeer(a));
  locks.cleanupLockForPeer(asPeer(b));
  presence.cleanupPresenceForPeer(asPeer(a));
  presence.cleanupPresenceForPeer(asPeer(b));
  vi.advanceTimersByTime(1000);
  removePeer(asPeer(a));
  removePeer(asPeer(b));
  db.close();
  vi.restoreAllMocks();
});
describe("editing locks and presence", () => {
  it("sends new peers the existing lock state", () => {
    locks.initializeLockForPeer(asPeer(a));
    expect(lastMessage(a)).toEqual({ type: "editing-status", payload: {} });
    expect(b.send).not.toHaveBeenCalled();
  });
  it("takes identity from the verified session and rejects competing lock/unlock attempts", () => {
    expect(
      lockMessage(a, {
        type: "lockIssue",
        payload: { issueId: 1, username: "forged" },
      }),
    ).toBe(true);
    expect(lastMessage(a).payload[1]).toMatchObject({
      username: admin.username,
      displayName: admin.name,
      peer: "a",
    });
    // Every logged-in user sees the lock.
    expect(lastMessage(b)).toEqual(lastMessage(a));
    for (const type of ["lockIssue", "unlockIssue"])
      expect(lockMessage(b, { type, payload: { issueId: 1 } })).toBe(false);
    expect(lastMessage(b).payload[1].peer).toBe("a");
    expect(
      lockMessage(a, {
        type: "unlockIssue",
        payload: { issueId: 1 },
      }),
    ).toBe(true);
    expect(lastMessage(a).payload).toEqual({});
  });
  it("rejects unauthenticated/missing issue messages and ignores other domains", () => {
    // A visitor has no verified user.
    expect(
      locks.handleLockMessage(
        asPeer(a),
        { type: "lockIssue", payload: { issueId: 1 } },
        undefined,
      ),
    ).toBe(false);
    expect(
      locks.handleLockMessage(asPeer(a), { type: "clearMyLocks" }, undefined),
    ).toBe(false);
    expect(lockMessage(b, { type: "lockIssue" })).toBe(false);
    expect(lockMessage(b, { type: "unknown" })).toBe(false);
  });
  it("clears only the reconnecting peer's locks and tolerates repeated cleanup", () => {
    lockMessage(a, { type: "lockIssue", issueId: 1 });
    lockMessage(b, {
      type: "lockIssue",
      payload: { issueId: 2 },
    });
    expect(lockMessage(a, { type: "clearMyLocks" })).toBe(true);
    expect(lastMessage(a).payload).toEqual({
      2: expect.objectContaining({ peer: "b" }),
    });
    expect(lockMessage(a, { type: "clearMyLocks" })).toBe(true);
    removePeer(asPeer(b));
    locks.cleanupLockForPeer(asPeer(b));
    vi.advanceTimersByTime(500);
    expect(lastMessage(a).payload).toEqual({});
  });
  it("expires idle locks and allows another peer after the timeout", () => {
    lockMessage(a, {
      type: "lockIssue",
      payload: { issueId: 3 },
    });
    vi.advanceTimersByTime(15 * 60000 + 1);
    expect(
      lockMessage(b, {
        type: "lockIssue",
        payload: { issueId: 3 },
      }),
    ).toBe(true);
    expect(lastMessage(b).payload[3].peer).toBe("b");
    // Expired locks are announced, so clients stop showing them.
    a.send.mockClear();
    vi.advanceTimersByTime(16 * 60000);
    expect(lastMessage(a)).toEqual({ type: "editing-status", payload: {} });
  });
  it("announces verified users when they connect and removes them when they leave", () => {
    presence.initializePresenceForPeer(asPeer(a), user());
    expect(lastMessage(a).payload).toEqual([
      expect.objectContaining({ userId: 1, username: admin.username }),
    ]);
    expect(lastMessage(a).payload[0]).not.toHaveProperty("password_hash");
    presence.initializePresenceForPeer(asPeer(b), user(member));
    expect(lastMessage(b).payload).toHaveLength(2);
    expect(lastMessage(a).payload).toHaveLength(2);
    removePeer(asPeer(b));
    presence.cleanupPresenceForPeer(asPeer(b));
    vi.advanceTimersByTime(1000);
    expect(lastMessage(a).payload).toEqual([
      expect.objectContaining({ peerId: "a" }),
    ]);
    presence.cleanupPresenceForPeer(asPeer(b));
  });
});
