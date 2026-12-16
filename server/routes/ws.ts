import type { Peer as WebSocketPeer } from "crossws";

import type { SessionUser } from "../database/schema";
import { verifyToken } from "../utils/verifyToken";
import { closePeer, dispatchMessage, openPeer } from "../realtime/gateway";
import { sendTo } from "../realtime/peers";

const AUTH_COOKIE = "auth.token";

function readCookie(header: string | null | undefined, name: string) {
  for (const part of header?.split(";") ?? []) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return undefined;
}

/**
 * A browser sends cookies with every WebSocket handshake, also from other
 * sites. Only trust the auth cookie when the page is on our own host.
 */
function isSameOrigin(headers: Headers | undefined) {
  const origin = headers?.get("origin");
  if (!origin) return true; // Not a browser: no cookies are sent along.
  const host = headers?.get("x-forwarded-host") ?? headers?.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The logged-in user from the auth cookie, or undefined for visitors. */
async function userFromHandshake(
  peer: WebSocketPeer,
): Promise<SessionUser | undefined> {
  const headers = peer.request?.headers;
  if (!isSameOrigin(headers)) {
    console.error("[ws] Auth cookie genegeerd: andere origin");
    return undefined;
  }
  const token = readCookie(headers?.get("cookie"), AUTH_COOKIE);
  if (!token) return undefined;
  try {
    return await verifyToken(token);
  } catch (error) {
    console.error("[ws] Token in cookie ongeldig:", error);
    return undefined;
  }
}

// Peers that closed while their handshake was still being verified.
const closedPeers = new WeakSet<WebSocketPeer>();

/**
 * The single realtime connection. It only identifies the user; the features
 * that use the connection are gateways, registered in
 * server/plugins/realtime.ts.
 */
export default defineWebSocketHandler({
  async open(peer: WebSocketPeer) {
    const user = await userFromHandshake(peer);
    if (closedPeers.has(peer)) return;
    if (user) sendTo(peer, "peer-connected", peer.toString());
    openPeer(peer, user);
  },

  message(peer, message) {
    try {
      const data = JSON.parse(message.toString());
      if (!dispatchMessage(peer, data)) {
        console.log("[ws] Onbekend berichttype:", data.type);
      }
    } catch (error) {
      console.error("[ws] Bericht verwerken mislukt:", error);
    }
  },

  close(peer: WebSocketPeer) {
    closedPeers.add(peer);
    closePeer(peer);
  },

  error(peer: WebSocketPeer, error: Error) {
    console.error(`[ws] Fout voor peer ${peer.toString()}:`, error);
  },
});
