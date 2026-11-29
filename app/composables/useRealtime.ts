import { createSharedComposable, useWebSocket } from "@vueuse/core";
import type {
  AnyWebSocketMessage,
  WebSocketEvents,
} from "~~/shared/types/WebSocketMessages";

type MessageSubscriber = (message: AnyWebSocketMessage) => void;

// The server sends these once per connection and then only on change. They
// are replayed to late subscribers, such as a store created after login.
const SNAPSHOT_TYPES = new Set([
  "peer-connected",
  "online-users",
  "editing-status",
]);

/**
 * The app's single realtime connection. Every visitor receives issue
 * notifications; for logged-in users the server also handles locks, presence
 * and comments. The server identifies the user by the auth cookie when the
 * connection opens, so it reconnects whenever the token changes.
 */
export const useRealtime = createSharedComposable(() => {
  const subscribers = new Set<MessageSubscriber>();
  const reconnectHandlers = new Set<() => void>();
  const snapshots = new Map<string, AnyWebSocketMessage>();
  // Set by the server once it knows the user; null for visitors.
  const peerId = ref<string | null>(null);
  let hasConnected = false;

  const requestUrl = useRequestURL();
  const protocol = requestUrl.protocol === "https:" ? "wss" : "ws";
  const socket = useWebSocket(`${protocol}://${requestUrl.host}/ws`, {
    autoReconnect: { retries: -1, delay: 1000 },
    onConnected() {
      // Let consumers catch up on what they missed while disconnected.
      if (hasConnected) reconnectHandlers.forEach((handler) => handler());
      hasConnected = true;
    },
    onMessage(_ws, event) {
      let message: AnyWebSocketMessage;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        console.error("Ongeldig WebSocket-bericht:", error);
        return;
      }
      if (message.type === "peer-connected") peerId.value = message.payload;
      if (SNAPSHOT_TYPES.has(message.type))
        snapshots.set(message.type, message);
      subscribers.forEach((subscriber) => subscriber(message));
    },
    onError(_ws, error) {
      console.error("WebSocket fout:", error);
    },
  });

  watch(socket.status, (status) => {
    if (status === "OPEN") return;
    peerId.value = null;
    snapshots.clear();
  });

  // Login, logout and token refresh: reconnect so the server sees the new
  // cookie. "post" runs after the auth module has written the cookie.
  const { token } = useAuth();
  watch(token, () => socket.open(), { flush: "post" });

  function subscribe(subscriber: MessageSubscriber) {
    subscribers.add(subscriber);
    snapshots.forEach((message) => subscriber(message));
    return () => {
      subscribers.delete(subscriber);
    };
  }

  function onReconnect(handler: () => void) {
    reconnectHandlers.add(handler);
    return () => {
      reconnectHandlers.delete(handler);
    };
  }

  function send<T extends keyof WebSocketEvents>(
    type: T,
    payload: WebSocketEvents[T],
  ) {
    socket.send(JSON.stringify({ type, payload }), false);
  }

  return {
    status: socket.status,
    peerId: readonly(peerId),
    subscribe,
    onReconnect,
    send,
  };
});
