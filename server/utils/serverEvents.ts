import type { WebSocketEvents } from "~~/shared/types/WebSocketMessages";
import { getEmitter } from "./getEmitter";

/**
 * Domain events within the server: event name → payload. Routes emit them;
 * gateways in server/realtime forward them to the clients.
 */
export interface ServerEvents {
  "issue:created": WebSocketEvents["issue-created"];
  "issue:modified": WebSocketEvents["issue-modified"];
  "issue:deleted": WebSocketEvents["issue-deleted"];
  "issues:imported": WebSocketEvents["issues-imported"];
  "issues:modified": WebSocketEvents["issues-modified"];
  "issues:deleted": WebSocketEvents["issues-deleted"];
  "comment:created": WebSocketEvents["comment-created"];
  "comment:modified": WebSocketEvents["comment-modified"];
  "comment:deleted": WebSocketEvents["comment-deleted"];
  "categories:changed": undefined;
  "tags:changed": undefined;
}

export type ServerEventName = keyof ServerEvents;

/** Events without payload are emitted without an argument. */
type PayloadArgs<E extends ServerEventName> = ServerEvents[E] extends undefined
  ? []
  : [payload: ServerEvents[E]];

export function emitEvent<E extends ServerEventName>(
  event: E,
  ...args: PayloadArgs<E>
): void {
  getEmitter().emit(event, ...args);
}

export function onEvent<E extends ServerEventName>(
  event: E,
  listener: (payload: ServerEvents[E]) => void,
): void {
  getEmitter().on(event, listener);
}
