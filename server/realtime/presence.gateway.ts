import type { Peer as WebSocketPeer } from "crossws";
import type { OnlineUser } from "~~/shared/types/WebSocketMessages";
import type { SessionUser } from "../database/schema";
import { defineGateway } from "./gateway";
import { broadcast } from "./peers";

const onlineUsers = new Map<string, OnlineUser>();

// Helper function to get public user list (including peerIds for client-side filtering)
function getPublicUserList(): OnlineUser[] {
  return Array.from(onlineUsers.values());
}

/**
 * Marks a verified user as online and shares the updated list with every
 * logged-in user, including the one who just connected.
 */
export function initializePresenceForPeer(
  peer: WebSocketPeer,
  user: SessionUser,
) {
  const peerId = peer.toString();
  onlineUsers.set(peerId, {
    peerId,
    username: user.username,
    name: user.name || null,
    userId: user.id,
    connectedAt: Date.now(),
  });
  console.log(`${user.name || user.username} is nu online`);

  broadcast("users", "online-users", getPublicUserList());
}

export function cleanupPresenceForPeer(peer: WebSocketPeer) {
  const peerId = peer.toString();
  const user = onlineUsers.get(peerId);

  // Clean up online users
  if (user) {
    onlineUsers.delete(peerId);
    console.log(`${user.username} is nu offline`);

    // Broadcast updated user list after a short delay to handle reconnections
    setTimeout(() => {
      broadcast("users", "online-users", getPublicUserList());
    }, 1000);
  }
}

/** Online users, shared among logged-in users. */
export default defineGateway({
  name: "presence",
  open(peer, user) {
    if (user) initializePresenceForPeer(peer, user);
  },
  close: cleanupPresenceForPeer,
});
