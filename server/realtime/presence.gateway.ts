import type { Peer as WebSocketPeer } from "crossws";
import type { OnlineUser } from "~~/shared/types/WebSocketMessages";
import type { User } from "../database/schema";
import { defineGateway } from "./gateway";

const onlineUsers = new Map<string, OnlineUser>();

// Helper function to get public user list (including peerIds for client-side filtering)
function getPublicUserList(): OnlineUser[] {
  return Array.from(onlineUsers.values());
}

/**
 * Marks a verified user as online and shares the updated list with everyone,
 * including the user who just connected.
 */
export function initializePresenceForPeer(peer: WebSocketPeer, user: User) {
  peer.subscribe("presence");

  const peerId = peer.toString();
  onlineUsers.set(peerId, {
    peerId,
    username: user.username,
    name: user.name || null,
    userId: user.id,
    connectedAt: Date.now(),
  });
  console.log(`${user.name || user.username} is nu online`);

  const message = JSON.stringify({
    type: "online-users",
    payload: getPublicUserList(),
  });
  peer.publish("presence", message);
  peer.send(message);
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
      const userList = getPublicUserList();
      peer.publish(
        "presence",
        JSON.stringify({
          type: "online-users",
          payload: userList,
        }),
      );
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
