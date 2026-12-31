import { defineGateway } from "./gateway";

/** Issue changes, for every visitor of the map. */
export default defineGateway({
  name: "issues",
  events: {
    "issue:created": { type: "issue-created", to: "all" },
    "issue:modified": { type: "issue-modified", to: "all" },
    "issue:deleted": { type: "issue-deleted", to: "all" },
    "issues:imported": { type: "issues-imported", to: "all" },
    "issues:modified": { type: "issues-modified", to: "all" },
    "issues:deleted": { type: "issues-deleted", to: "all" },
  },
});
