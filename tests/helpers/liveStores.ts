// Gedeelde opzet voor toestand die via de realtimeverbinding binnenkomt.
//
// Echt zijn Vue, Pinia, VueUse en de stores en composables zelf. Nep zijn:
// - useRealtime: `peerId` is gezet zolang de server de gebruiker kent
//   (verbonden); `send` onthoudt wat naar de server ging; receiveFromServer()
//   bootst een bericht van de server na. Een testbestand laat useRealtime zelf
//   met vi.mock `getSocket()` teruggeven;
// - useUserSession: ingelogd als gebruiker 1 ("Me");
// - useSnackbar: onthoudt alleen welke meldingen getoond moesten worden;
// - useSelectedIssue: onderwerp 1 is geselecteerd.
import { afterEach, beforeEach, vi } from "vitest";
import { nextTick, ref } from "vue";
import type {
  AnyWebSocketMessage,
  OnlineUser,
} from "../../shared/types/WebSocketMessages";
import { vueGlobals, withSetup } from "./vue";
import { useIssueLocks } from "../../app/composables/useIssueLocks";

export const getSocket = vi.fn();

export const OWN_PEER = "self";
/** Na zoveel milliseconden zonder verbinding verschijnt een waarschuwing. */
export const WARNING_DELAY_MS = 3000;

export const SELF: OnlineUser = {
  peerId: OWN_PEER,
  username: "me",
  name: "Me",
  userId: 1,
  connectedAt: 1,
};
export const OTHER: OnlineUser = {
  peerId: "other",
  username: "other",
  name: "Other User",
  userId: 2,
  connectedAt: 2,
};

/** Een lock zoals de server die in `editing-status` meestuurt. */
export function lockBy(peer: string, displayName: string, username = "user") {
  return { peer, username, displayName, lockedAt: 1 };
}

let receive: (message: AnyWebSocketMessage) => void;
export const socket = {
  peerId: ref<string | null>(null),
  send: vi.fn(),
  subscribe: vi.fn(),
};
export const loggedIn = ref(true);
const user = ref<{ id: number; name: string } | null>({
  id: 1,
  name: "Me",
});
export const snackbar = {
  showPersistent: vi.fn(),
  hide: vi.fn(),
  showMessage: vi.fn(),
};
export const selectedId = ref<number | null>(1);

/** Opruimstappen na elke test: componenten unmounten, stores opheffen. */
export const cleanups: Array<() => void> = [];

/** Zet voor elke test in dit bestand een verbroken verbinding klaar. */
export function setupLiveStores() {
  beforeEach(() => {
    vueGlobals();
    vi.clearAllMocks();
    socket.peerId.value = null;
    selectedId.value = 1;
    loggedIn.value = true;
    user.value = { id: 1, name: "Me" };
    // Na afmelden komen berichten niet meer bij de luisteraar aan.
    socket.subscribe.mockImplementation((listener) => {
      receive = listener;
      return () => (receive = () => {});
    });
    getSocket.mockReturnValue(socket);
    vi.stubGlobal("useUserSession", () => ({ loggedIn, user }));
    vi.stubGlobal("useSnackbar", () => snackbar);
    vi.stubGlobal("storeToRefs", (value: unknown) => value);
    vi.stubGlobal("useSelectedIssue", () => ({ selectedId }));
    vi.stubGlobal("useIssueLocks", useIssueLocks);
  });
  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    vi.unstubAllGlobals();
  });
}

/** Draait een composable in een component dat na de test wordt opgeruimd. */
export function mountComposable<T>(composable: () => T) {
  const mounted = withSetup(composable);
  cleanups.push(() => mounted.wrapper.unmount());
  return mounted;
}

/** Maakt een Pinia-store in een component en heft hem na de test op. */
export function mountStore<T extends { $dispose(): void }>(store: () => T) {
  const { value } = mountComposable(store);
  cleanups.push(() => value.$dispose());
  return value;
}

export async function connect() {
  socket.peerId.value = OWN_PEER;
  await nextTick();
}

export async function disconnect() {
  socket.peerId.value = null;
  await nextTick();
}

export async function receiveFromServer(type: string, payload: unknown) {
  receive({ type, payload } as AnyWebSocketMessage);
  await nextTick();
}

/** De berichten die naar de server zijn gestuurd, als "lockIssue 1". */
export function sentMessages() {
  return socket.send.mock.calls.map(
    ([type, payload]: [string, { issueId: number }]) =>
      `${type} ${payload.issueId}`,
  );
}
