import { registerGateways } from "../realtime/gateway";
import issues from "../realtime/issues.gateway";
import comments from "../realtime/comments.gateway";
import categoriesAndTags from "../realtime/categoriesAndTags.gateway";
import locks from "../realtime/locks.gateway";
import presence from "../realtime/presence.gateway";

// The gateways of the realtime connection, like `providers` in a NestJS
// module. They do not depend on each other, so the order does not matter.
export default defineNitroPlugin(() => {
  registerGateways([issues, comments, categoriesAndTags, locks, presence]);
});
