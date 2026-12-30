// Aanwezigheid (wie is online) op de websocketserver.
// Opzet: helpers/realtime.
import { describe, expect, it, vi } from "vitest";
import { admin } from "../helpers/server";
import {
  context,
  setupRealtime,
  PRESENCE_CLEANUP_DELAY_MS,
  peerA,
  peerB,
  usersByPeer,
  asPeer,
  lastMessage,
  onlinePeersSeenBy,
  disconnect,
} from "../helpers/realtime";

vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

setupRealtime();

describe("aanwezigheid", () => {
  it("meldt een ingelogde gebruiker als online zodra die verbindt", () => {
    context.presence.initializePresenceForPeer(asPeer(peerA), usersByPeer.a!);

    expect(lastMessage(peerA).payload).toEqual([
      expect.objectContaining({
        peerId: "a",
        userId: admin.id,
        username: admin.username,
      }),
    ]);
  });

  it("deelt geen wachtwoordhash in de lijst met online gebruikers", () => {
    context.presence.initializePresenceForPeer(asPeer(peerA), usersByPeer.a!);

    expect(lastMessage(peerA).payload[0]).not.toHaveProperty("password_hash");
  });

  it("stuurt de bijgewerkte lijst naar alle ingelogde gebruikers", () => {
    context.presence.initializePresenceForPeer(asPeer(peerA), usersByPeer.a!);
    context.presence.initializePresenceForPeer(asPeer(peerB), usersByPeer.b!);

    expect(onlinePeersSeenBy(peerA)).toEqual(["a", "b"]);
    expect(onlinePeersSeenBy(peerB)).toEqual(["a", "b"]);
  });

  it("haalt een gebruiker kort na het verbreken van de verbinding uit de lijst", () => {
    context.presence.initializePresenceForPeer(asPeer(peerA), usersByPeer.a!);
    context.presence.initializePresenceForPeer(asPeer(peerB), usersByPeer.b!);

    disconnect(peerB);

    expect(onlinePeersSeenBy(peerA)).toEqual(["a"]);
  });

  it("negeert het opruimen van een peer die niet online was", () => {
    context.presence.cleanupPresenceForPeer(asPeer(peerB));
    vi.advanceTimersByTime(PRESENCE_CLEANUP_DELAY_MS);

    expect(peerA.send).not.toHaveBeenCalled();
  });
});
