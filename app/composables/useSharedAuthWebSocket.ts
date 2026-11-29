import { createSharedComposable, useWebSocket } from "@vueuse/core";
import type {
  AnyWebSocketMessage,
  WebSocketEvents,
} from "~~/shared/types/WebSocketMessages";

/**
 * WebSocket message event bus for authenticated user features
 * Allows multiple stores to subscribe to messages without processing duplicates
 */
type WebSocketSubscriber = (message: AnyWebSocketMessage) => void;

const createAuthWebSocketEventBus = () => {
  const subscribers = new Set<WebSocketSubscriber>();

  return {
    subscribe(callback: WebSocketSubscriber) {
      subscribers.add(callback);
      return () => subscribers.delete(callback);
    },
    publish(data: string) {
      try {
        const message = JSON.parse(data) as AnyWebSocketMessage;
        subscribers.forEach((callback) => callback(message));
      } catch (error) {
        console.error("Failed to parse auth WebSocket message:", error);
      }
    },
  };
};

/**
 * Shared WebSocket connection for all authenticated user features (locks + presence)
 * Singleton pattern with reference counting to minimize overhead
 */
const useSharedAuthConnection = createSharedComposable(() => {
  let wsInstance: ReturnType<typeof useWebSocket> | null = null;
  let eventBus: ReturnType<typeof createAuthWebSocketEventBus> | null = null;
  let refCount = 0;
  const peerId = ref<string | null>(null);
  const requestUrl = useRequestURL();
  const protocol = requestUrl.protocol === "https:" ? "wss" : "ws";

  const { token } = useAuth();

  // Include JWT token as query parameter for authentication.
  // Read the token on every (re)connect: the connection is created before login
  // and the token is refreshed later on.
  // Strip "Bearer " prefix if present - JWT verification expects raw token
  const getWebsocketUrl = () => {
    const cleanToken = token.value?.replace(/^Bearer\s+/i, "") || "";
    const tokenParam = cleanToken
      ? `?token=${encodeURIComponent(cleanToken)}`
      : "";
    return `${protocol}://${requestUrl.host}/ts/auth${tokenParam}`;
  };

  eventBus = createAuthWebSocketEventBus();

  wsInstance = useWebSocket(getWebsocketUrl, {
    immediate: false, // Don't connect immediately - controlled by auth state
    autoConnect: false, // Don't reconnect on token refresh; open() is controlled by auth state
    autoReconnect: {
      retries: -1, // Infinite retries
      delay: 1000,
      onFailed() {
        console.error(
          "Auth WebSocket verbinding herstellen mislukt na meerdere pogingen",
        );
      },
    },
    onConnected() {
      console.debug("Auth WebSocket verbonden");
      console.debug(
        "WebSocket status na verbinding:",
        wsInstance?.status.value,
      );
    },
    onDisconnected() {
      console.debug("Auth WebSocket verbinding verbroken");
      console.debug(
        "WebSocket status na verbreking:",
        wsInstance?.status.value,
      );
      // Clear peer ID on disconnect
      peerId.value = null;
    },
    onError(error) {
      console.error("Auth WebSocket fout:", error);
    },
  });

  // Watch the WebSocket data and publish to event bus (only once per message)
  watch(
    () => wsInstance!.data.value,
    (data) => {
      if (data) {
        try {
          const message = JSON.parse(data as string);

          // Handle authentication errors
          if (message.type === "error") {
            console.error(
              "Auth WebSocket fout:",
              message.payload?.message || "Onbekende fout",
            );
            // Close the connection if there's an auth error
            wsInstance?.close();
            return;
          }

          // Store peer ID centrally when received
          if (message.type === "peer-connected") {
            peerId.value = message.payload as string;
          }
        } catch (error) {
          console.error("Failed to parse message for peer ID:", error);
        }
        eventBus!.publish(data as string);
      }
    },
  );

  return () => {
    refCount++;

    // Type-safe send method
    const sendMessage = <T extends keyof WebSocketEvents>(
      type: T,
      payload: WebSocketEvents[T],
    ) => {
      const message = { type, payload };
      wsInstance!.send(JSON.stringify(message));
    };

    return {
      subscribe: eventBus!.subscribe,
      status: wsInstance.status,
      peerId: readonly(peerId), // Expose peer ID as readonly
      close: () => {
        refCount--;
        if (refCount <= 0) {
          wsInstance?.close();
          refCount = 0;
        }
      },
      open: wsInstance.open,
      sendMessage, // New type-safe send
    };
  };
});

export function useSharedAuthWebSocket() {
  return useSharedAuthConnection()();
}
