import type { Peer } from "crossws";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { getEmitter } from "../server/utils/getEmitter";
const verify = vi.hoisted(() => vi.fn());
vi.mock("../server/utils/verifyToken", () => ({ verifyToken: verify }));
type Handlers = {
  open(peer: Peer): unknown;
  close(peer: Peer): unknown;
  message(
    peer: Peer,
    message: {
      toString(): string;
    },
  ): unknown;
  error(peer: Peer, error: Error): unknown;
};
let ws: Handlers;
function peer(
  id: string,
  { token = "valid", origin = "http://localhost" } = {},
) {
  const headers = new Headers({ host: "localhost" });
  if (origin) headers.set("origin", origin);
  if (token) headers.set("cookie", `other=1; auth.token=${token}`);
  return {
    toString: () => id,
    send: vi.fn(),
    close: vi.fn(),
    request: { url: "http://localhost/ws", headers },
  };
}
const cast = (p: ReturnType<typeof peer>) => p as unknown as Peer;
const sent = (p: ReturnType<typeof peer>) =>
  p.send.mock.calls.map(([data]) => JSON.parse(data).type);
const testUser = { id: 1, username: "test", name: "Test", role: "user" };
beforeAll(async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("defineWebSocketHandler", (handlers: Handlers) => handlers);
  ws = (await import("../server/routes/ws")).default as unknown as Handlers;
  // Nitro runs the realtime plugin at startup.
  vi.stubGlobal("defineNitroPlugin", (plugin: () => void) => plugin);
  const plugin = (await import("../server/plugins/realtime"))
    .default as unknown as () => void;
  plugin();
});
beforeEach(() => {
  verify.mockReset().mockResolvedValue(testUser);
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  getEmitter().removeAllListeners();
});
it("identifies users by the auth cookie, initializes their channels and cleans up on close", async () => {
  const p = peer("authorized");
  await ws.open(cast(p));
  expect(verify).toHaveBeenLastCalledWith("valid");
  // The peer ID comes first; the plugins' snapshots follow in any order.
  expect(sent(p)[0]).toBe("peer-connected");
  expect(sent(p).toSorted()).toEqual([
    "editing-status",
    "online-users",
    "peer-connected",
  ]);
  // Locks use the user from the cookie, not from the message.
  const lock = (type: string) =>
    ws.message(cast(p), {
      toString: () =>
        JSON.stringify({ type, payload: { issueId: 1, username: "forged" } }),
    });
  lock("lockIssue");
  const status = JSON.parse(p.send.mock.calls.at(-1)![0]);
  expect(status.payload[1]).toMatchObject({
    username: "test",
    peer: "authorized",
  });
  lock("unlockIssue");
  ws.message(cast(p), { toString: () => JSON.stringify({ type: "unknown" }) });
  ws.message(cast(p), { toString: () => "not JSON" });
  ws.error(cast(p), new Error("socket"));
  ws.close(cast(p));
  vi.advanceTimersByTime(1000);
  const received = p.send.mock.calls.length;
  getEmitter().emit("comment:created", { id: 1 });
  expect(p.send).toHaveBeenCalledTimes(received);
});
it("treats visitors without a valid cookie or from another origin as anonymous", async () => {
  verify.mockRejectedValueOnce(new Error("expired"));
  const visitors = [
    peer("no-cookie", { token: "" }),
    peer("expired"),
    peer("foreign", { origin: "https://evil.test" }),
    peer("bad-origin", { origin: "not a url" }),
  ];
  for (const visitor of visitors) {
    await ws.open(cast(visitor));
    expect(visitor.close).not.toHaveBeenCalled();
    // Lock requests from visitors are refused.
    ws.message(cast(visitor), {
      toString: () =>
        JSON.stringify({ type: "lockIssue", payload: { issueId: 1 } }),
    });
    expect(visitor.send).not.toHaveBeenCalled();
  }
  expect(verify).toHaveBeenCalledTimes(1);
  visitors.forEach((visitor) => ws.close(cast(visitor)));
});
it("ignores a peer that closed while its token was being verified", async () => {
  let resolve: (user: typeof testUser) => void = () => {};
  verify.mockReturnValueOnce(new Promise((r) => (resolve = r)));
  const p = peer("gone");
  const opening = ws.open(cast(p));
  ws.close(cast(p));
  resolve(testUser);
  await opening;
  expect(p.send).not.toHaveBeenCalled();
  getEmitter().emit("issue:created", { id: 3 });
  expect(p.send).not.toHaveBeenCalled();
});
it("accepts non-browser clients without an origin", async () => {
  const p = peer("cli", { origin: "" });
  await ws.open(cast(p));
  expect(sent(p)).toContain("peer-connected");
  ws.close(cast(p));
});
it("broadcasts issue notifications to every peer and never to closed peers", async () => {
  const a = peer("a"),
    b = peer("b", { token: "" });
  await ws.open(cast(a));
  await ws.open(cast(b));
  a.send.mockClear();
  for (const [event, type] of [
    ["issue:created", "issue-created"],
    ["issue:modified", "issue-modified"],
    ["issue:deleted", "issue-deleted"],
    ["issues:imported", "issues-imported"],
    ["issues:deleted", "issues-deleted"],
    ["categories:changed", "categories-changed"],
    ["tags:changed", "tags-changed"],
  ]) {
    const payload = event!.endsWith(":changed")
      ? {}
      : { id: 1, title: "Issue", ids: [1] };
    getEmitter().emit(event!, payload);
    expect(a.send).toHaveBeenLastCalledWith(JSON.stringify({ type, payload }));
    expect(b.send).toHaveBeenLastCalledWith(JSON.stringify({ type, payload }));
  }
  ws.close(cast(a));
  getEmitter().emit("issue:created", { id: 2 });
  expect(a.send).toHaveBeenCalledTimes(7);
  expect(b.send).toHaveBeenCalledTimes(8);
  ws.close(cast(b));
});
it("broadcasts comment events only to logged-in peers that are still connected", async () => {
  const user1 = peer("user-1"),
    user2 = peer("user-2"),
    visitor = peer("visitor", { token: "" });
  for (const p of [user1, user2, visitor]) await ws.open(cast(p));
  [user1, user2, visitor].forEach((p) => p.send.mockClear());

  const created = { id: 10, issue_id: 1, body: "Comment" };
  getEmitter().emit("comment:created", created);
  const createdMessage = JSON.stringify({
    type: "comment-created",
    payload: created,
  });
  expect(user1.send).toHaveBeenCalledWith(createdMessage);
  expect(user2.send).toHaveBeenCalledWith(createdMessage);
  expect(visitor.send).not.toHaveBeenCalled();

  ws.close(cast(user1));
  user1.send.mockClear();
  const modified = { id: 10, issue_id: 1, body: "Updated" };
  getEmitter().emit("comment:modified", modified);
  const deleted = { id: 10, issue_id: 1, soft: true };
  getEmitter().emit("comment:deleted", deleted);
  expect(user1.send).not.toHaveBeenCalled();
  expect(user2.send).toHaveBeenCalledWith(
    JSON.stringify({ type: "comment-modified", payload: modified }),
  );
  expect(user2.send).toHaveBeenCalledWith(
    JSON.stringify({ type: "comment-deleted", payload: deleted }),
  );
  expect(visitor.send).not.toHaveBeenCalled();
  ws.close(cast(user2));
  ws.close(cast(visitor));
});
