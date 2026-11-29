import { EventEmitter } from "events";

const eventEmitter = new EventEmitter();

// Gateways in server/realtime register their listeners once at startup, one per
// event, not per connection.
eventEmitter.setMaxListeners(20);

export function getEmitter() {
  return eventEmitter;
}
