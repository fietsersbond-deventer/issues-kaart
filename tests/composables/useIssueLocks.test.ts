// @vitest-environment jsdom
//
// Welke onderwerpen bewerkt worden, ook via useIssueEditAvailability.
// Opzet: helpers/liveStores.
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { useIssueLocks } from "../../app/composables/useIssueLocks";
import { useIssueEditAvailability } from "../../app/composables/useIssueEditAvailability";
import {
  setupLiveStores,
  cleanups,
  getSocket,
  OWN_PEER,
  lockBy,
  socket,
  loggedIn,
  selectedId,
  mountStore,
  connect,
  disconnect,
  receiveFromServer,
  sentMessages,
} from "../helpers/liveStores";

vi.mock("../../app/composables/useRealtime", () => ({
  useRealtime: () => getSocket(),
}));

setupLiveStores();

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
