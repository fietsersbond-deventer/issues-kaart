// @vitest-environment jsdom
//
// Wie er online is.
// Opzet: helpers/liveStores.
import { describe, expect, it, vi } from "vitest";
import { useOnlineUsers } from "../../app/composables/useOnlineUsers";
import {
  setupLiveStores,
  getSocket,
  SELF,
  OTHER,
  snackbar,
  mountStore,
  connect,
  disconnect,
  receiveFromServer,
} from "../helpers/liveStores";

vi.mock("../../app/composables/useRealtime", () => ({
  useRealtime: () => getSocket(),
}));

setupLiveStores();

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
