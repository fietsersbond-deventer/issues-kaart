import type { Peer as WebSocketPeer } from "crossws";

import type { WebSocketEvents } from "~~/shared/types/WebSocketMessages";

/**
 * "all": every connected client; "users": logged-in clients only; "visitors":
 * everyone else.
 */
export type PeerGroup = "all" | "users" | "visitors";

const groups: Record<PeerGroup, Set<WebSocketPeer>> = {
  all: new Set(),
  users: new Set(),
  visitors: new Set(),
};

/** Adds a connected peer to a group. */
export function addPeer(peer: WebSocketPeer, group: PeerGroup): void {
  groups[group].add(peer);
}

/** Removes a peer from every group. */
export function removePeer(peer: WebSocketPeer): void {
  Object.values(groups).forEach((peers) => peers.delete(peer));
}

/** Sends a typed message to one peer. */
export function sendTo<T extends keyof WebSocketEvents>(
  peer: WebSocketPeer,
  type: T,
  payload: WebSocketEvents[T],
): void {
  peer.send(JSON.stringify({ type, payload }));
}

/** Sends a typed message to every peer in the group. */
export function broadcast<T extends keyof WebSocketEvents>(
  group: PeerGroup,
  type: T,
  payload: WebSocketEvents[T],
): void {
  const message = JSON.stringify({ type, payload });
  groups[group].forEach((peer) => peer.send(message));
}
