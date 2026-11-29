import { defineGateway } from "./gateway";

/**
 * Categories and tags are small lists: the message only names the list that
 * changed, and clients reload it.
 */
export default defineGateway({
  name: "categories-and-tags",
  events: {
    "categories:changed": { type: "categories-changed", to: "all" },
    "tags:changed": { type: "tags-changed", to: "all" },
  },
});
