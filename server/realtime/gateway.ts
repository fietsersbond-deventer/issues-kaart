import type { Peer as WebSocketPeer } from "crossws";

import type { WebSocketEvents } from "~~/shared/types/WebSocketMessages";
import type { SessionUser } from "../database/schema";
import {
  onEvent,
  type ServerEventName,
  type ServerEvents,
} from "../utils/serverEvents";
import { addPeer, broadcast, removePeer, type PeerGroup } from "./peers";

/**
 * Where a server event goes: a WebSocket message type whose payload accepts
 * the event's payload, and the peers that receive it. A message to "all" can have
 * `forVisitors`: visitors receive the payload it returns instead of the full one.
 */
type EventRoute<E extends ServerEventName> = {
  [T in keyof WebSocketEvents]: ServerEvents[E] extends WebSocketEvents[T]
    ? | { type: T; to: PeerGroup; forVisitors?: never }
      | {
          type: T;
          to: "all";
          forVisitors: (payload: WebSocketEvents[T]) => WebSocketEvents[T];
        }
    : never;
}[keyof WebSocketEvents];

/**
 * A feature that uses the realtime connection, like a NestJS gateway.
 * Register it in server/plugins/realtime.ts.
 */
export interface Gateway {
  name: string;
  /**
   * Server events to forward to the clients.
   * The compiler checks that the payload fits the WebSocket message.
   */
  events?: { [E in ServerEventName]?: EventRoute<E> };
  /** A peer connected; `user` is undefined for visitors. */
  open?(peer: WebSocketPeer, user: SessionUser | undefined): void;
  /**
   * A parsed client message; `user` is undefined for visitors. Return true
   * when this gateway handled it.
   */
  message?(
    peer: WebSocketPeer,
    data: unknown,
    user: SessionUser | undefined,
  ): boolean;
  /** The peer disconnected. */
  close?(peer: WebSocketPeer): void;
}

export function defineGateway(gateway: Gateway): Gateway {
  return gateway;
}

const gateways = new Map<string, Gateway>();
// The verified user of each logged-in peer, from the handshake.
const users = new Map<WebSocketPeer, SessionUser>();

/** Registers gateways once; registering a name again is ignored. */
export function registerGateways(list: Gateway[]): void {
  for (const gateway of list) {
    if (gateways.has(gateway.name)) continue;
    gateways.set(gateway.name, gateway);
    const events = Object.entries(gateway.events ?? {}) as [
      ServerEventName,
      EventRoute<ServerEventName>,
    ][];
    for (const [event, { type, to, forVisitors }] of events) {
      // EventRoute has already checked that the payload fits `type`.
      onEvent(event, (payload) => {
        const message = payload as WebSocketEvents[typeof type];
        if (!forVisitors) {
          broadcast(to, type, message);
          return;
        }
        const toVisitorMessage = forVisitors as (
          full: typeof message,
        ) => typeof message;
        broadcast("users", type, message);
        broadcast("visitors", type, toVisitorMessage(message));
      });
    }
  }
}

export function openPeer(
  peer: WebSocketPeer,
  user: SessionUser | undefined,
): void {
  addPeer(peer, "all");
  if (user) {
    users.set(peer, user);
    addPeer(peer, "users");
  } else {
    addPeer(peer, "visitors");
  }
  gateways.forEach((gateway) => gateway.open?.(peer, user));
}

/** Returns whether any gateway handled the message. */
export function dispatchMessage(peer: WebSocketPeer, data: unknown): boolean {
  const user = users.get(peer);
  let handled = false;
  gateways.forEach((gateway) => {
    if (gateway.message?.(peer, data, user)) handled = true;
  });
  return handled;
}

/**
 * Closes the connections of a user whose sessions were revoked. The browser
 * reconnects by itself and is then a visitor, until the user logs in again.
 */
export function disconnectUser(userId: number): void {
  users.forEach((user, peer) => {
    if (user.id === userId) peer.close();
  });
}

export function closePeer(peer: WebSocketPeer): void {
  removePeer(peer);
  users.delete(peer);
  gateways.forEach((gateway) => gateway.close?.(peer));
}
