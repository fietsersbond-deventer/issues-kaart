import type { H3Event, EventHandlerRequest } from "h3";
import type { DatabaseSync } from "node:sqlite";
import { canUseSection } from "~~/server/utils/canUseSection";
import { hasUnknownTags } from "~~/server/utils/issueTags";

/** Alleen wie het onderdeel Tags mag gebruiken, maakt via een onderwerp nieuwe tags aan. */
export function requireTagCreation(
  event: H3Event<EventHandlerRequest>,
  db: DatabaseSync,
  tags: unknown,
) {
  if (tags === undefined || !hasUnknownTags(db, tags)) return;
  if (!canUseSection(event.context.user, "tags")) {
    throw createError({
      statusCode: 403,
      message: "Je mag geen nieuwe tags aanmaken",
    });
  }
}
