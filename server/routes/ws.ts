import type { Peer as WebSocketPeer } from "crossws";

import type { SessionUser } from "../database/schema";
import { findSessionUser } from "../utils/sessions";
import { isSameOrigin } from "../utils/isSameOrigin";
import { closePeer, dispatchMessage, openPeer } from "../realtime/gateway";
import { sendTo } from "../realtime/peers";

/** The logged-in user from the session cookie, or undefined for visitors. */
async function userFromHandshake(
  peer: WebSocketPeer,
): Promise<SessionUser | undefined> {
  const headers = peer.request?.headers;
  if (!isSameOrigin(headers)) {
    console.error("[ws] Auth cookie genegeerd: andere origin");
    return undefined;
  }
  try {
    const session = await getUserSession(peer);
    const token = session.secure?.sessionToken;
    return token ? findSessionUser(token) : undefined;
  } catch (error) {
    console.error("[ws] Sessiecookie ongeldig:", error);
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
