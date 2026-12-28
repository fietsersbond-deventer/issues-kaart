import type { DatabaseSync } from "node:sqlite";
import type { H3Event } from "h3";
import { getIssueIdFromIdentifier } from "~~/server/utils/issueSlugs";

/** Het id van het onderwerp in de URL (id of slug); anders een 400 of 404. */
export function requireIssueId(event: H3Event, db: DatabaseSync): number {
  const identifier = getRouterParam(event, "id");
  if (!identifier) {
    throw createError({ statusCode: 400, message: "Issue ID is required" });
  }
  const issueId = getIssueIdFromIdentifier(db, identifier);
  if (issueId === null) {
    throw createError({
      statusCode: 404,
      message: `Issue with ID or slug ${identifier} not found`,
    });
  }
  return issueId;
}
