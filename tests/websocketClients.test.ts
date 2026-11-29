// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref, toValue } from "vue";
import { vueGlobals } from "./helpers/vue";
const transport = vi.hoisted(() => vi.fn());
vi.mock("@vueuse/core", async (original) => ({
  ...(await original<typeof import("@vueuse/core")>()),
  useWebSocket: transport,
}));
let scope: ReturnType<typeof effectScope>;
let token: ReturnType<typeof ref<string | null>>;
let socket: {
  data: ReturnType<typeof ref<string | null>>;
  status: ReturnType<typeof ref<string>>;
  send: ReturnType<typeof vi.fn>;
  open: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
};
beforeEach(() => {
  vi.resetModules();
  vueGlobals();
  scope = effectScope();
  socket = {
    data: ref<string | null>(null),
    status: ref("CLOSED"),
    send: vi.fn(),
    open: vi.fn(),
    close: vi.fn(),
  };
  transport.mockReset().mockReturnValue(socket);
  token = ref<string | null>("Bearer test-token");
  vi.stubGlobal("useAuth", () => ({ token }));
  vi.stubGlobal("useRequestURL", () => new URL("https://example.test/lijst"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  scope.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe("shared WebSocket clients", () => {
  it("shares one notify transport and delivers each message once to subscribed consumers", async () => {
    const { useSharedIssuesWebSocket } =
      await import("../app/composables/useSharedIssuesWebSocket");
    const first = scope.run(useSharedIssuesWebSocket)!;
    const second = scope.run(useSharedIssuesWebSocket)!;
    const a = vi.fn(),
      b = vi.fn();
    const unsubscribe = first.subscribe(a);
    second.subscribe(b);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport.mock.calls[0]![0]).toContain("/ts/notify");
    expect(transport.mock.calls[0]![0]).toBe("wss://example.test/ts/notify");
    const payload = { type: "issue-deleted", payload: { id: 1 } };
    socket.data.value = JSON.stringify(payload);
    await nextTick();
    expect(a).toHaveBeenCalledExactlyOnceWith(payload);
    expect(b).toHaveBeenCalledExactlyOnceWith(payload);
    unsubscribe();
    socket.data.value = JSON.stringify({ ...payload, payload: { id: 2 } });
    await nextTick();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
    socket.data.value = "malformed";
    await nextTick();
    expect(b).toHaveBeenCalledTimes(2);
    first.open();
    first.close();
    expect(socket.open).toHaveBeenCalledTimes(1);
    expect(socket.close).toHaveBeenCalledTimes(1);
  });
  it("normalizes auth tokens, tracks peer IDs, sends typed messages and reference-counts closes", async () => {
    const { useSharedAuthWebSocket } =
      await import("../app/composables/useSharedAuthWebSocket");
    const first = scope.run(useSharedAuthWebSocket)!;
    const second = scope.run(useSharedAuthWebSocket)!;
    expect(transport).toHaveBeenCalledTimes(1);
    expect(toValue(transport.mock.calls[0]![0])).toBe(
      "wss://example.test/ts/auth?token=test-token",
    );
    token.value = null;
    expect(toValue(transport.mock.calls[0]![0])).toBe(
      "wss://example.test/ts/auth",
    );
    token.value = "Bearer refreshed-token";
    expect(toValue(transport.mock.calls[0]![0])).toBe(
      "wss://example.test/ts/auth?token=refreshed-token",
    );
    const listener = vi.fn(),
      stop = first.subscribe(listener);
    socket.data.value = JSON.stringify({
      type: "peer-connected",
      payload: "peer-1",
    });
    await nextTick();
    expect(first.peerId.value).toBe("peer-1");
    expect(listener).toHaveBeenCalledTimes(1);
    first.sendMessage("lockIssue", { issueId: 3 });
    expect(socket.send).toHaveBeenCalledWith(
      JSON.stringify({ type: "lockIssue", payload: { issueId: 3 } }),
    );
    stop();
    socket.data.value = "not-json";
    await nextTick();
    expect(listener).toHaveBeenCalledTimes(1);
    const callbacks = transport.mock.calls[0]![1];
    callbacks.onDisconnected();
    expect(first.peerId.value).toBeNull();
    first.close();
    expect(socket.close).not.toHaveBeenCalled();
    second.close();
    expect(socket.close).toHaveBeenCalledTimes(1);
    socket.data.value = JSON.stringify({
      type: "error",
      payload: { message: "unauthorized" },
    });
    await nextTick();
    expect(socket.close).toHaveBeenCalledTimes(2);
  });
  it("builds the auth connection without accessing window and keeps subscribers isolated after disposal", async () => {
    const { useSharedAuthWebSocket } =
      await import("../app/composables/useSharedAuthWebSocket");
    vi.stubGlobal("window", undefined);
    const first = scope.run(useSharedAuthWebSocket)!;
    const listener = vi.fn();
    first.subscribe(listener);
    expect(first.status.value).toBe("CLOSED");
    expect(first.peerId.value).toBeNull();
    scope.stop();
    scope = effectScope();
    const second = scope.run(useSharedAuthWebSocket)!;
    expect(transport).toHaveBeenCalledTimes(2);
    socket.data.value = JSON.stringify({
      type: "peer-connected",
      payload: "new-peer",
    });
    await nextTick();
    expect(listener).not.toHaveBeenCalled();
    expect(second.peerId.value).toBe("new-peer");
  });
  it("keeps the shared auth transport active when its first consumer is disposed", async () => {
    const { useSharedAuthWebSocket } =
      await import("../app/composables/useSharedAuthWebSocket");
    const first = scope.run(useSharedAuthWebSocket)!;
    const firstScope = scope;
    scope = effectScope();
    const second = scope.run(useSharedAuthWebSocket)!;
    const listener = vi.fn();
    second.subscribe(listener);
    first.close();
    firstScope.stop();
    socket.data.value = JSON.stringify({
      type: "peer-connected",
      payload: "shared-peer",
    });
    await nextTick();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(second.peerId.value).toBe("shared-peer");
    expect(socket.close).not.toHaveBeenCalled();
  });
});
