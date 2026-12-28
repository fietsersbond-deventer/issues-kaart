// @vitest-environment jsdom
//
// Tests voor de toestand die via de realtimeverbinding binnenkomt: de
// verbindingsstatus (useConnectionStatus), wie er online is (useOnlineUsers)
// en welke onderwerpen bewerkt worden (useIssueLocks, useIssueEditAvailability
// en useIssueEditLock).
//
// Echt zijn Vue, Pinia, VueUse en de stores en composables zelf. Nep zijn:
// - useRealtime: `peerId` is gezet zolang de server de gebruiker kent
//   (verbonden); `send` onthoudt wat naar de server ging; `subscribe` bewaart
//   de luisteraar, zodat de test berichten van de server kan nabootsen;
// - useUserSession: ingelogd als gebruiker 1 ("Me");
// - useSnackbar: onthoudt alleen welke meldingen getoond moesten worden;
// - useSelectedIssue: onderwerp 1 is geselecteerd.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import type {
  AnyWebSocketMessage,
  OnlineUser,
} from "../shared/types/WebSocketMessages";
import { vueGlobals, withSetup } from "./helpers/vue";
import { useConnectionStatus } from "../app/composables/useConnectionStatus";
import { useOnlineUsers } from "../app/composables/useOnlineUsers";
import { useIssueLocks } from "../app/composables/useIssueLocks";
import { useIssueEditAvailability } from "../app/composables/useIssueEditAvailability";
import { useIssueEditLock } from "../app/composables/useIssueEditLock";

const getSocket = vi.hoisted(() => vi.fn());
vi.mock("../app/composables/useRealtime", () => ({
  useRealtime: getSocket,
}));

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const OWN_PEER = "self";
/** Na zoveel milliseconden zonder verbinding verschijnt een waarschuwing. */
const WARNING_DELAY_MS = 3000;

const SELF: OnlineUser = {
  peerId: OWN_PEER,
  username: "me",
  name: "Me",
  userId: 1,
  connectedAt: 1,
};
const OTHER: OnlineUser = {
  peerId: "other",
  username: "other",
  name: "Other User",
  userId: 2,
  connectedAt: 2,
};

/** Een lock zoals de server die in `editing-status` meestuurt. */
function lockBy(peer: string, displayName: string, username = "user") {
  return { peer, username, displayName, lockedAt: 1 };
}

// ---------------------------------------------------------------------------
// Nepverbinding en overige Nuxt-toestand
// ---------------------------------------------------------------------------

let receive: (message: AnyWebSocketMessage) => void;
const socket = {
  peerId: ref<string | null>(null),
  send: vi.fn(),
  subscribe: vi.fn(),
};
const loggedIn = ref(true);
const user = ref<{ id: number; name: string } | null>({ id: 1, name: "Me" });
const snackbar = {
  showPersistent: vi.fn(),
  hide: vi.fn(),
  showMessage: vi.fn(),
};
const selectedId = ref<number | null>(1);

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

/** Opruimstappen na elke test: componenten unmounten, stores opheffen. */
const cleanups: Array<() => void> = [];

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

/** Draait een composable in een component dat na de test wordt opgeruimd. */
function mountComposable<T>(composable: () => T) {
  const mounted = withSetup(composable);
  cleanups.push(() => mounted.wrapper.unmount());
  return mounted;
}

/** Maakt een Pinia-store in een component en heft hem na de test op. */
function mountStore<T extends { $dispose(): void }>(store: () => T) {
  const { value } = mountComposable(store);
  cleanups.push(() => value.$dispose());
  return value;
}

async function connect() {
  socket.peerId.value = OWN_PEER;
  await nextTick();
}

async function disconnect() {
  socket.peerId.value = null;
  await nextTick();
}

async function receiveFromServer(type: string, payload: unknown) {
  receive({ type, payload } as AnyWebSocketMessage);
  await nextTick();
}

/** De berichten die naar de server zijn gestuurd, als "lockIssue 1". */
function sentMessages() {
  return socket.send.mock.calls.map(
    ([type, payload]: [string, { issueId: number }]) =>
      `${type} ${payload.issueId}`,
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("verbindingsstatus", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Mount twee componenten die de gedeelde verbindingsstatus gebruiken. */
  function mountTwoConsumers() {
    return [
      mountComposable(useConnectionStatus),
      mountComposable(useConnectionStatus),
    ];
  }

  it("is verbonden zodra de server de gebruiker kent", async () => {
    const { value } = mountComposable(useConnectionStatus);
    await connect();
    expect(value.isConnected.value).toBe(true);
  });

  it("waarschuwt niet als het verbinden na laden of inloggen kort duurt", async () => {
    mountComposable(useConnectionStatus);
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS - 2000);
    await connect();
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS + 2000);
    expect(snackbar.showPersistent).not.toHaveBeenCalled();
  });

  it("waarschuwt één keer, ook met meerdere gebruikers, als de verbinding wegblijft", async () => {
    const [first] = mountTwoConsumers();
    await connect();

    await disconnect();
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS);

    expect(first!.value.isConnected.value).toBe(false);
    expect(snackbar.showPersistent).toHaveBeenCalledExactlyOnceWith(
      "Verbinding verbroken",
    );
  });

  it("verbergt de waarschuwing en meldt herstel als de verbinding terugkomt", async () => {
    mountComposable(useConnectionStatus);
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS);

    await connect();

    expect(snackbar.hide).toHaveBeenCalledTimes(1);
    expect(snackbar.showMessage).toHaveBeenCalledWith("Verbinding hersteld");
  });

  it("verbergt de waarschuwing bij uitloggen, zonder herstel te melden", async () => {
    mountComposable(useConnectionStatus);
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS);

    loggedIn.value = false;
    await nextTick();

    expect(snackbar.hide).toHaveBeenCalledTimes(1);
    expect(snackbar.showMessage).not.toHaveBeenCalled();
  });

  it("waarschuwt niet meer als geen component de status nog gebruikt", async () => {
    const consumers = mountTwoConsumers();
    await connect();
    consumers.forEach(({ wrapper }) => wrapper.unmount());

    await disconnect();
    await vi.advanceTimersByTimeAsync(WARNING_DELAY_MS);

    expect(snackbar.showPersistent).not.toHaveBeenCalled();
  });
});

describe("online gebruikers", () => {
  /** Een tweede sessie van dezelfde andere gebruiker, later verbonden. */
  const OTHER_NEWER = { ...OTHER, peerId: "newer", connectedAt: 3 };

  async function onlineUsers() {
    const store = mountStore(() => useOnlineUsers());
    await connect();
    return store;
  }

  it("telt de eigen enige sessie niet mee", async () => {
    const store = await onlineUsers();
    await receiveFromServer("online-users", [SELF]);
    expect(store.displayedUserCount).toBe(0);
  });

  it("toont van een andere gebruiker alleen de nieuwste sessie", async () => {
    const store = await onlineUsers();
    await receiveFromServer("online-users", [SELF, OTHER, OTHER_NEWER]);
    expect(store.displayedOnlineUsers).toEqual([OTHER_NEWER]);
  });

  it("toont de eigen sessie één keer als je meerdere sessies hebt", async () => {
    const store = await onlineUsers();
    const secondSession = { ...SELF, peerId: "second" };
    await receiveFromServer("online-users", [SELF, secondSession, OTHER]);
    expect(store.displayedOnlineUsers).toEqual([OTHER, SELF]);
    expect(store.onlineUserCount).toBe(3);
  });

  it("meldt dat een andere gebruiker inlogt", async () => {
    const store = await onlineUsers();
    await receiveFromServer("online-users", [SELF]);
    await receiveFromServer("online-users", [SELF, OTHER]);
    expect(store.onlineUserCount).toBe(2);
    expect(snackbar.showMessage).toHaveBeenCalledWith(
      "Other User is ook ingelogd",
      "info",
    );
  });

  it("meldt dat een andere gebruiker uitlogt", async () => {
    await onlineUsers();
    await receiveFromServer("online-users", [SELF, OTHER]);
    await receiveFromServer("online-users", [SELF]);
    expect(snackbar.showMessage).toHaveBeenCalledWith(
      "Other User is uitgelogd",
      "info",
    );
  });

  it("vergeet de online gebruikers als de verbinding wegvalt", async () => {
    const store = await onlineUsers();
    await receiveFromServer("online-users", [SELF, OTHER]);
    await disconnect();
    expect(store.onlineUsers).toEqual([]);
  });

  // Initialen komen uit de naam, anders uit de gebruikersnaam, anders "U".
  it.each([
    { name: "Other User", username: "other", initials: "OU" },
    { name: null, username: "other", initials: "OT" },
    { name: "", username: "", initials: "U" },
  ])(
    "geeft $initials als initialen voor naam '$name' en gebruikersnaam '$username'",
    async ({ name, username, initials }) => {
      const store = await onlineUsers();
      expect(store.getUserInitials({ ...OTHER, name, username })).toBe(
        initials,
      );
    },
  );

  it("geeft elke gebruiker dezelfde neutrale avatarkleur", async () => {
    const store = await onlineUsers();
    expect(store.getUserAvatarColor(OTHER)).toBe("#424242");
  });
});

describe("locks op onderwerpen", () => {
  // Onderwerp 2 wordt door een ander bewerkt, onderwerp 3 door onszelf.
  const EDITING_STATUS = {
    2: lockBy("other", "Other"),
    3: lockBy(OWN_PEER, "Me"),
  };
  const FREE = { isConnected: true, isLockedByOther: false, canEdit: true };
  const LOCKED_BY_OTHER = {
    isConnected: true,
    isLockedByOther: "Other",
    canEdit: false,
  };

  async function connectedLocks() {
    const store = mountStore(() => useIssueLocks());
    await connect();
    return store;
  }

  async function locksWithEditingStatus() {
    const store = await connectedLocks();
    await receiveFromServer("editing-status", EDITING_STATUS);
    return store;
  }

  describe("aanvragen en vrijgeven", () => {
    it("vraagt een lock aan bij de server", async () => {
      const store = await connectedLocks();
      store.acquireLock(1);
      expect(sentMessages()).toEqual(["lockIssue 1"]);
    });

    it("geeft een lock vrij bij de server", async () => {
      const store = await connectedLocks();
      store.acquireLock(1);
      store.releaseLock(1);
      expect(sentMessages()).toEqual(["lockIssue 1", "unlockIssue 1"]);
    });

    it("vernieuwt een lock hoogstens één keer per minuut", async () => {
      vi.useFakeTimers();
      cleanups.push(() => vi.useRealTimers());
      const store = await connectedLocks();

      store.refreshLock(1);
      store.refreshLock(1);
      expect(sentMessages()).toEqual(["lockIssue 1"]);

      vi.advanceTimersByTime(61_000);
      store.refreshLock(1);
      expect(sentMessages()).toEqual(["lockIssue 1", "lockIssue 1"]);
    });

    it("stuurt niets zonder verbinding", () => {
      const store = mountStore(() => useIssueLocks());
      store.acquireLock(9);
      expect(sentMessages()).toEqual([]);
    });

    it("negeert het vrijgeven van een onderwerp zonder lock", async () => {
      const store = await connectedLocks();
      store.releaseLock(5);
      expect(sentMessages()).toEqual([]);
    });
  });

  describe("locks van anderen", () => {
    it("een onderwerp van een ander is op diens naam gelockt", async () => {
      const store = await locksWithEditingStatus();
      expect(store.isLocked(2)).toBe("Other");
    });

    it("een eigen lock geldt niet als gelockt", async () => {
      const store = await locksWithEditingStatus();
      expect(store.isLocked(3)).toBe(false);
    });

    it("een onderwerp zonder lock is niet gelockt", async () => {
      const store = await locksWithEditingStatus();
      expect(store.isLocked(99)).toBe(false);
    });

    it("de lijst met locks bevat alleen die van anderen", async () => {
      const store = await locksWithEditingStatus();
      expect(store.locks).toEqual({ 2: "Other" });
    });

    it("toont de gebruikersnaam als de bewerker geen weergavenaam heeft", async () => {
      const store = await connectedLocks();
      await receiveFromServer("editing-status", {
        4: lockBy("other", "", "fallback"),
      });
      expect(store.isLocked(4)).toBe("fallback");
    });

    it("het geselecteerde onderwerp is gelockt door een ander", async () => {
      const store = await locksWithEditingStatus();
      selectedId.value = 2;
      expect(store.isLockedByOther).toBe("Other");
    });

    it("zonder geselecteerd onderwerp is niets gelockt door een ander", async () => {
      const store = await locksWithEditingStatus();
      selectedId.value = null;
      expect(store.isLockedByOther).toBe(false);
    });

    it("vergeet de locks van anderen als de verbinding wegvalt", async () => {
      const store = await locksWithEditingStatus();
      await disconnect();
      expect(store.locks).toEqual({});
    });

    it("negeert lockberichten na cleanup", async () => {
      const store = await connectedLocks();
      store.cleanup();
      await receiveFromServer("editing-status", EDITING_STATUS);
      expect(store.locks).toEqual({});
    });
  });

  describe("bewerkbaarheid", () => {
    // Bewerken kan alleen met verbinding en als niemand anders het onderwerp bewerkt.
    it.each([
      { issueId: 2, expected: LOCKED_BY_OTHER },
      { issueId: 3, expected: FREE },
      { issueId: null, expected: FREE },
    ])("onderwerp $issueId met verbinding", async ({ issueId, expected }) => {
      const store = await locksWithEditingStatus();
      expect(store.getEditAvailability(issueId)).toEqual(expected);
    });

    it("zonder verbinding kan niets bewerkt worden", async () => {
      const store = await locksWithEditingStatus();
      await disconnect();
      expect(store.getEditAvailability(3)).toEqual({
        isConnected: false,
        isLockedByOther: false,
        canEdit: false,
      });
    });

    it("de lock van een ander telt al voordat de lijst na verbreken is gewist", async () => {
      // Direct na verbreken (vóór de volgende tick) staan de locks er nog.
      const store = await locksWithEditingStatus();
      socket.peerId.value = null;
      expect(store.getEditAvailability(2)).toEqual({
        isConnected: false,
        isLockedByOther: "Other",
        canEdit: false,
      });
    });

    it("useIssueEditAvailability volgt het gekozen onderwerp", async () => {
      await locksWithEditingStatus();
      const issueId = ref<number | null>(2);
      const availability = useIssueEditAvailability(issueId);
      expect(availability.isLockedByOther.value).toBe("Other");
      expect(availability.canEdit.value).toBe(false);

      issueId.value = 3;

      expect(availability.isLockedByOther.value).toBe(false);
      expect(availability.canEdit.value).toBe(true);
    });

    it("useIssueEditAvailability volgt de verbinding", async () => {
      await locksWithEditingStatus();
      const availability = useIssueEditAvailability(3);
      expect(availability.isConnected.value).toBe(true);

      socket.peerId.value = null;

      expect(availability.isConnected.value).toBe(false);
      expect(availability.canEdit.value).toBe(false);
    });
  });

  describe("na opnieuw verbinden", () => {
    it("vraagt eigen locks opnieuw aan", async () => {
      const store = await connectedLocks();
      store.acquireLock(2);
      await disconnect();
      socket.send.mockClear();

      await connect();

      expect(sentMessages()).toEqual(["lockIssue 2"]);
    });

    it("vraagt eigen locks opnieuw aan na uit- en weer inloggen", async () => {
      // Uitloggen verbreekt de verbinding; de server geeft de locks dan vrij.
      const store = await connectedLocks();
      store.acquireLock(9);
      loggedIn.value = false;
      await disconnect();
      socket.send.mockClear();

      loggedIn.value = true;
      await connect();

      expect(sentMessages()).toEqual(["lockIssue 9"]);
    });

    it("vraagt een vrijgegeven lock niet opnieuw aan", async () => {
      const store = await connectedLocks();
      store.acquireLock(2);
      store.releaseLock(2);
      await disconnect();
      socket.send.mockClear();

      await connect();

      expect(sentMessages()).toEqual([]);
    });
  });
});

describe("lock van een bewerkformulier", () => {
  beforeEach(() => {
    socket.peerId.value = OWN_PEER;
  });

  /** Mount een formulier dat het onderwerp `issueId` bewerkt. */
  function mountEditor(issueId: Parameters<typeof useIssueEditLock>[0]) {
    const editor = mountComposable(() => useIssueEditLock(issueId));
    // De store ontstaat in het formulier; hef hem na de test op.
    const store = useIssueLocks();
    cleanups.push(() => store.$dispose());
    return editor.wrapper;
  }

  it("vraagt een lock aan voor het onderwerp", () => {
    mountEditor(1);
    expect(sentMessages()).toEqual(["lockIssue 1"]);
  });

  it("wisselt de lock als het formulier een ander onderwerp krijgt", async () => {
    const issueId = ref<number | null>(1);
    mountEditor(issueId);

    issueId.value = 2;
    await nextTick();

    expect(sentMessages()).toEqual([
      "lockIssue 1",
      "unlockIssue 1",
      "lockIssue 2",
    ]);
  });

  it("geeft de lock vrij zonder nieuwe aan te vragen als het onderwerp wegvalt", async () => {
    const issueId = ref<number | null>(1);
    mountEditor(issueId);

    issueId.value = null;
    await nextTick();

    expect(sentMessages()).toEqual(["lockIssue 1", "unlockIssue 1"]);
  });

  it("geeft de lock vrij als het formulier sluit", () => {
    mountEditor(1).unmount();
    expect(sentMessages()).toEqual(["lockIssue 1", "unlockIssue 1"]);
  });

  it("houdt een gedeelde lock tot het laatste formulier hem loslaat", async () => {
    const issueId = ref<number | null>(1);
    mountEditor(issueId);
    const secondEditor = mountEditor(1);

    issueId.value = 2;
    await nextTick();
    expect(sentMessages()).not.toContain("unlockIssue 1");

    secondEditor.unmount();
    expect(sentMessages()).toContain("unlockIssue 1");
  });
});
