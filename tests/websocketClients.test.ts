// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";
import { vueGlobals } from "./helpers/vue";
const transport = vi.hoisted(() => vi.fn());
vi.mock("@vueuse/core", async (original) => ({
  ...(await original<typeof import("@vueuse/core")>()),
  useWebSocket: transport,
}));
let scope: ReturnType<typeof effectScope>;
let socket: {
  status: ReturnType<typeof ref<string>>;
  send: ReturnType<typeof vi.fn>;
  open: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
};
let token: ReturnType<typeof ref<string | null>>;
beforeEach(() => {
  vi.resetModules();
  vueGlobals();
  scope = effectScope();
  socket = {
    status: ref("CLOSED"),
    send: vi.fn(),
    open: vi.fn(),
    close: vi.fn(),
  };
  transport.mockReset().mockReturnValue(socket);
  token = ref<string | null>(null);
  vi.stubGlobal("useAuth", () => ({ token }));
  vi.stubGlobal("useRequestURL", () => new URL("https://example.test/lijst"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  scope.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function setup() {
  const { useRealtime } = await import("../app/composables/useRealtime");
  return scope.run(useRealtime)!;
}
// Simulates the callbacks useWebSocket would call.
function transportCallbacks(call = 0) {
  const [url, options] = transport.mock.calls[call]!;
  return {
    url,
    options,
    receive: (message: unknown) =>
      options.onMessage(null, {
        data: typeof message === "string" ? message : JSON.stringify(message),
      }),
  };
}
describe("realtime connection", () => {
  it("shares one transport and delivers each message once to subscribed consumers", async () => {
    const first = await setup();
    const second = await setup();
    const a = vi.fn(),
      b = vi.fn();
    const unsubscribe = first.subscribe(a);
    second.subscribe(b);
    expect(transport).toHaveBeenCalledTimes(1);
    const { url, receive } = transportCallbacks();
    expect(url).toBe("wss://example.test/ws");
    const payload = { type: "issue-deleted", payload: { id: 1 } };
    receive(payload);
    expect(a).toHaveBeenCalledExactlyOnceWith(payload);
    expect(b).toHaveBeenCalledExactlyOnceWith(payload);
    unsubscribe();
    receive({ ...payload, payload: { id: 2 } });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
    receive("malformed");
    expect(b).toHaveBeenCalledTimes(2);
  });
  it("calls reconnect handlers on every connection after the first", async () => {
    const realtime = await setup();
    const handler = vi.fn();
    const stop = realtime.onReconnect(handler);
    const { options } = transportCallbacks();
    options.onConnected();
    expect(handler).not.toHaveBeenCalled();
    options.onConnected();
    expect(handler).toHaveBeenCalledTimes(1);
    stop();
    options.onConnected();
    expect(handler).toHaveBeenCalledTimes(1);
  });
  it("reconnects when the token changes so the server reads the new auth cookie", async () => {
    await setup();
    expect(socket.open).not.toHaveBeenCalled();
    token.value = "Bearer login";
    await nextTick();
    expect(socket.open).toHaveBeenCalledTimes(1);
    token.value = "Bearer refreshed";
    await nextTick();
    expect(socket.open).toHaveBeenCalledTimes(2);
    token.value = null;
    await nextTick();
    expect(socket.open).toHaveBeenCalledTimes(3);
  });
  it("tracks the peer ID while the server knows the user and sends typed messages", async () => {
    const realtime = await setup();
    const { receive } = transportCallbacks();
    socket.status.value = "OPEN";
    await nextTick();
    expect(realtime.peerId.value).toBeNull();
    receive({ type: "peer-connected", payload: "peer-1" });
    expect(realtime.peerId.value).toBe("peer-1");
    realtime.send("lockIssue", { issueId: 3 });
    expect(socket.send).toHaveBeenCalledWith(
      JSON.stringify({ type: "lockIssue", payload: { issueId: 3 } }),
      false,
    );
    socket.status.value = "CONNECTING";
    await nextTick();
    expect(realtime.peerId.value).toBeNull();
  });
  it("replays the latest state snapshots to late subscribers until the connection is lost", async () => {
    const realtime = await setup();
    const { receive } = transportCallbacks();
    socket.status.value = "OPEN";
    await nextTick();
    const peer = { type: "peer-connected", payload: "peer-1" };
    const users = { type: "online-users", payload: [{ peerId: "peer-1" }] };
    receive(peer);
    receive({ type: "online-users", payload: [] });
    receive(users);
    receive({ type: "issue-deleted", payload: { id: 1 } });
    const late = vi.fn();
    realtime.subscribe(late);
    expect(late.mock.calls).toEqual([[peer], [users]]);
    socket.status.value = "CONNECTING";
    await nextTick();
    const afterDisconnect = vi.fn();
    realtime.subscribe(afterDisconnect);
    expect(afterDisconnect).not.toHaveBeenCalled();
  });
  it("builds the connection without accessing window and keeps subscribers isolated after disposal", async () => {
    vi.stubGlobal("window", undefined);
    const first = await setup();
    const listener = vi.fn();
    first.subscribe(listener);
    expect(first.status.value).toBe("CLOSED");
    scope.stop();
    scope = effectScope();
    const second = await setup();
    expect(transport).toHaveBeenCalledTimes(2);
    transportCallbacks(1).receive({
      type: "peer-connected",
      payload: "new-peer",
    });
    expect(listener).not.toHaveBeenCalled();
    expect(second.peerId.value).toBe("new-peer");
  });
});
