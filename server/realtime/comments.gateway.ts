import { defineGateway } from "./gateway";

/** Comments are only visible to logged-in users. */
export default defineGateway({
  name: "comments",
  events: {
    "comment:created": { type: "comment-created", to: "users" },
    "comment:modified": { type: "comment-modified", to: "users" },
    "comment:deleted": { type: "comment-deleted", to: "users" },
  },
});
