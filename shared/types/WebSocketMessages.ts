// Shared WebSocket message types for both client and server

import type { IssueSummary } from "./Issue";
import type { Comment } from "./Comment";

export interface OnlineUser {
  peerId: string;
  username: string;
  name: string | null;
  userId: number;
  connectedAt: number;
}

// Define payload types for each message type
// Updated: Server derives user info from verified JWT token
export interface WebSocketEvents {
  // Lock/editing messages (server derives user info from JWT)
  lockIssue: {
    issueId: number;
  };
  unlockIssue: {
    issueId: number;
  };
  "editing-status": Record<
    string,
    {
      peer: string;
      username: string;
      displayName: string;
      lockedAt: number;
    }
  >;

  // Presence messages (the server marks verified users online when they connect)
  "online-users": OnlineUser[];
  "peer-connected": string; // peer ID

  // Issue notification messages
  "issue-created": IssueSummary & {
    createdBy: string;
    createdByUserId: number;
  };
  "issue-modified": IssueSummary & {
    modifiedBy: string;
    modifiedByUserId: number;
  };
  "issue-deleted": {
    id: number;
    title: string;
    deletedBy: string;
    deletedByUserId: number;
  };
  // One message per bulk import instead of one per issue.
  "issues-imported": {
    count: number;
    createdBy: string;
    createdByUserId: number;
  };

  // One message per bulk change instead of one per issue.
  "issues-modified": {
    ids: number[];
    modifiedBy: string;
    modifiedByUserId: number;
  };

  // One message per bulk deletion instead of one per issue.
  "issues-deleted": {
    ids: number[];
    deletedBy: string;
    deletedByUserId: number;
  };

  // Category or tag added, changed or removed: clients reload the list.
  "categories-changed": undefined;
  "tags-changed": undefined;

  // Comment notification messages (authenticated channel only)
  "comment-created": Comment & { createdBy: string; createdByUserId: number };
  "comment-modified": Comment & {
    modifiedBy: string;
    modifiedByUserId: number;
  };
  "comment-deleted": {
    id: number;
    issue_id: number;
    deletedBy: string;
    deletedByUserId: number;
    soft: boolean;
  };
}

// Generic message structure
export interface WebSocketMessage<
  T extends keyof WebSocketEvents = keyof WebSocketEvents,
> {
  type: T;
  payload: WebSocketEvents[T];
}

// Union type for all possible messages
export type AnyWebSocketMessage = {
  [K in keyof WebSocketEvents]: WebSocketMessage<K>;
}[keyof WebSocketEvents];
