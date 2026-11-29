// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import type { AnyWebSocketMessage } from "../shared/types/WebSocketMessages";
import { vueGlobals, withSetup } from "./helpers/vue";
const getSocket = vi.hoisted(() => vi.fn());
vi.mock("../app/composables/useRealtime", () => ({
  useRealtime: getSocket,
}));
let receive: (message: AnyWebSocketMessage) => void;
// peerId is set while the server knows the user on the connection.
const socket = {
  peerId: ref<string | null>(null),
  send: vi.fn(),
  subscribe: vi.fn(),
};
const status = ref("authenticated"),
  user = ref<{
    id: number;
    name: string;
  } | null>({ id: 1, name: "Me" });
const snackbar = {
  showPersistent: vi.fn(),
  hide: vi.fn(),
  showMessage: vi.fn(),
};
const isEditing = ref(false),
  selectedId = ref<number | null>(1);
const wrappers: Array<{
  unmount(): void;
}> = [];
const stores: Array<{
  $dispose(): void;
}> = [];
beforeEach(() => {
  vueGlobals();
  vi.clearAllMocks();
  socket.peerId.value = null;
  isEditing.value = false;
  selectedId.value = 1;
  status.value = "authenticated";
  user.value = { id: 1, name: "Me" };
  socket.subscribe.mockImplementation((fn) => {
    receive = fn;
    return vi.fn();
  });
  getSocket.mockReturnValue(socket);
  vi.stubGlobal("useAuth", () => ({ status, data: user }));
  vi.stubGlobal("useSnackbar", () => snackbar);
  vi.stubGlobal("storeToRefs", (value: unknown) => value);
  vi.stubGlobal("useSelectedIssue", () => ({ selectedId }));
  vi.stubGlobal("useIsEditing", () => ({ isEditing }));
});
afterEach(() => {
  stores.splice(0).forEach((store) => store.$dispose());
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
});
function message(type: string, payload: unknown) {
  receive({ type, payload } as AnyWebSocketMessage);
}
describe("presence, connection warnings and editing lock stores", () => {
  it("warns once when the connection stays lost, announces recovery and ignores short reconnects", async () => {
    vi.useFakeTimers();
    const { useConnectionStatus } =
      await import("../app/composables/useConnectionStatus");
    const mounted = withSetup(useConnectionStatus);
    const secondConsumer = withSetup(useConnectionStatus);
    // Connecting after page load or login takes less than the warning delay.
    await vi.advanceTimersByTimeAsync(1000);
    socket.peerId.value = "self";
    await nextTick();
    await vi.advanceTimersByTimeAsync(5000);
    expect(mounted.value.isConnected.value).toBe(true);
    expect(snackbar.showPersistent).not.toHaveBeenCalled();

    socket.peerId.value = null;
    await nextTick();
    await vi.advanceTimersByTimeAsync(3000);
    expect(mounted.value.isConnected.value).toBe(false);
    expect(snackbar.showPersistent).toHaveBeenCalledExactlyOnceWith(
      "Verbinding verbroken",
    );
    socket.peerId.value = "self";
    await nextTick();
    expect(snackbar.hide).toHaveBeenCalledTimes(1);
    expect(snackbar.showMessage).toHaveBeenCalledWith("Verbinding hersteld");

    // Logging out while the warning is shown only hides it.
    socket.peerId.value = null;
    await nextTick();
    await vi.advanceTimersByTimeAsync(3000);
    snackbar.showMessage.mockClear();
    status.value = "unauthenticated";
    await nextTick();
    expect(snackbar.hide).toHaveBeenCalledTimes(2);
    expect(snackbar.showMessage).not.toHaveBeenCalled();

    secondConsumer.wrapper.unmount();
    mounted.wrapper.unmount();
    status.value = "authenticated";
    await nextTick();
    await vi.advanceTimersByTimeAsync(3000);
    expect(snackbar.showPersistent).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
  it("registers authenticated users, deduplicates peers and reports joins/leaves", async () => {
    const { useOnlineUsers } =
      await import("../app/composables/useOnlineUsers");
    const mounted = withSetup(() => useOnlineUsers());
    wrappers.push(mounted.wrapper);
    stores.push(mounted.value);
    const store = mounted.value;
    socket.peerId.value = "self";
    await nextTick();
    const self = {
      peerId: "self",
      username: "me",
      name: "Me",
      userId: 1,
      connectedAt: 1,
    };
    const other = {
      peerId: "other",
      username: "other",
      name: "Other User",
      userId: 2,
      connectedAt: 2,
    };
    message("online-users", [self]);
    await nextTick();
    expect(store.displayedUserCount).toBe(0);
    message("online-users", [
      self,
      other,
      { ...other, peerId: "newer", connectedAt: 3 },
    ]);
    await nextTick();
    expect(store.displayedOnlineUsers).toEqual([
      { ...other, peerId: "newer", connectedAt: 3 },
    ]);
    expect(snackbar.showMessage).toHaveBeenCalledWith(
      "Other User is ook ingelogd",
      "info",
    );
    message("online-users", [self, { ...self, peerId: "second" }, other]);
    await nextTick();
    expect(store.displayedUserCount).toBe(2);
    expect(store.onlineUserCount).toBe(3);
    message("online-users", [self]);
    await nextTick();
    expect(snackbar.showMessage).toHaveBeenCalledWith(
      "Other User is uitgelogd",
      "info",
    );
    expect(store.getUserInitials(other)).toBe("OU");
    expect(store.getUserInitials({ ...other, name: null })).toBe("OT");
    expect(store.getUserInitials({ ...other, name: "", username: "" })).toBe(
      "U",
    );
    expect(store.getUserAvatarColor(other)).toBe("#424242");
    socket.peerId.value = null;
    await nextTick();
    expect(store.onlineUsers).toEqual([]);
  });
  it("sends editing transitions, distinguishes own locks and clears stale locks on reconnect", async () => {
    const { useIssueLocks } = await import("../app/composables/useIssueLocks");
    const mounted = withSetup(() => useIssueLocks());
    wrappers.push(mounted.wrapper);
    stores.push(mounted.value);
    const store = mounted.value;
    socket.peerId.value = "self";
    await nextTick();
    store.acquireLock(1);
    expect(socket.send).toHaveBeenCalledWith("lockIssue", {
      issueId: 1,
    });
    store.releaseLock(1);
    expect(socket.send).toHaveBeenCalledWith("unlockIssue", {
      issueId: 1,
    });
    store.acquireLock(2);
    message("editing-status", {
      2: {
        peer: "other",
        username: "user",
        displayName: "Other",
        lockedAt: Date.now(),
      },
      3: {
        peer: "self",
        username: "me",
        displayName: "Me",
        lockedAt: Date.now(),
      },
    });
    expect(store.isLocked(2)).toBe("Other");
    expect(store.isLocked(3)).toBe(false);
    expect(store.isLocked(99)).toBe(false);
    expect(store.locks).toEqual({ 2: "Other" });
    vi.stubGlobal("useIssueLocks", () => store);
    const { useIssueEditAvailability } =
      await import("../app/composables/useIssueEditAvailability");
    const issueId = ref<number | null>(2);
    const availability = useIssueEditAvailability(issueId);
    expect(availability.isConnected.value).toBe(true);
    expect(availability.isLockedByOther.value).toBe("Other");
    expect(availability.canEdit.value).toBe(false);
    issueId.value = 3;
    expect(availability.isLockedByOther.value).toBe(false);
    expect(availability.canEdit.value).toBe(true);
    issueId.value = 2;
    expect(store.getEditAvailability(2)).toEqual({
      isConnected: true,
      isLockedByOther: "Other",
      canEdit: false,
    });
    expect(store.getEditAvailability(3)).toEqual({
      isConnected: true,
      isLockedByOther: false,
      canEdit: true,
    });
    expect(store.getEditAvailability(null)).toEqual({
      isConnected: true,
      isLockedByOther: false,
      canEdit: true,
    });
    socket.peerId.value = null;
    expect(availability.isConnected.value).toBe(false);
    expect(availability.canEdit.value).toBe(false);
    expect(store.getEditAvailability(2)).toEqual({
      isConnected: false,
      isLockedByOther: "Other",
      canEdit: false,
    });
    expect(store.getEditAvailability(null)).toEqual({
      isConnected: false,
      isLockedByOther: false,
      canEdit: false,
    });
    await nextTick();
    expect(store.locks).toEqual({});
    socket.peerId.value = "self";
    await nextTick();
    expect(socket.send).toHaveBeenLastCalledWith("lockIssue", {
      issueId: 2,
    });
    store.releaseLock(2);
    selectedId.value = null;
    await nextTick();
    socket.peerId.value = null;
    await nextTick();
    socket.peerId.value = "self";
    await nextTick();
    expect(socket.send).toHaveBeenLastCalledWith("unlockIssue", { issueId: 2 });
  });
  it("keeps availability and owned locks consistent across reconnect and authentication changes", async () => {
    const { useIssueLocks } = await import("../app/composables/useIssueLocks");
    const mounted = withSetup(() => useIssueLocks());
    wrappers.push(mounted.wrapper);
    const store = mounted.value;
    stores.push(store);
    store.acquireLock(9);
    expect(socket.send).not.toHaveBeenCalledWith("lockIssue", {
      issueId: 9,
    });
    store.releaseLock(9);
    store.releaseLock(9);
    socket.peerId.value = "self";
    await nextTick();
    store.acquireLock(9);
    message("editing-status", {
      4: { peer: "other", username: "fallback", displayName: "", lockedAt: 1 },
    });
    expect(store.getEditAvailability(4)).toEqual({
      isConnected: true,
      isLockedByOther: "fallback",
      canEdit: false,
    });
    // Logging out reconnects anonymously; the server then releases the locks.
    status.value = "unauthenticated";
    socket.peerId.value = null;
    await nextTick();
    expect(store.getEditAvailability(4).canEdit).toBe(false);
    socket.send.mockClear();
    status.value = "authenticated";
    socket.peerId.value = "self";
    await nextTick();
    expect(socket.send).toHaveBeenLastCalledWith("lockIssue", {
      issueId: 9,
    });
    store.releaseLock(9);
    store.cleanup();
  });
  it("acquires and releases edit-form locks as the issue changes and the form unmounts", async () => {
    socket.peerId.value = "self";
    const { useIssueEditLock } =
      await import("../app/composables/useIssueEditLock");
    const issueId = ref<number | null>(1);
    const mounted = withSetup(() => {
      useIssueEditLock(issueId);
      return null;
    });
    wrappers.push(mounted.wrapper);
    const secondEditor = withSetup(() => {
      useIssueEditLock(1);
      return null;
    });
    wrappers.push(secondEditor.wrapper);
    const store = (
      await import("../app/composables/useIssueLocks")
    ).useIssueLocks();
    stores.push(store);
    expect(socket.send).toHaveBeenCalledWith("lockIssue", {
      issueId: 1,
    });
    issueId.value = 2;
    await nextTick();
    expect(socket.send).not.toHaveBeenCalledWith("unlockIssue", {
      issueId: 1,
    });
    secondEditor.wrapper.unmount();
    wrappers.splice(wrappers.indexOf(secondEditor.wrapper), 1);
    expect(socket.send).toHaveBeenCalledWith("unlockIssue", {
      issueId: 1,
    });
    expect(socket.send).toHaveBeenCalledWith("lockIssue", {
      issueId: 2,
    });
    mounted.wrapper.unmount();
    expect(socket.send).toHaveBeenLastCalledWith("unlockIssue", {
      issueId: 2,
    });
  });
});
