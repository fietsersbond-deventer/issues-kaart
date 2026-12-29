import type { Issue, IssueSummary } from "../types/Issue";

/**
 * Turns an issue from a server notification into an Issue: parses the
 * geometry. The caller still adds the legend from the categories store.
 */
export function parseIssueRecord(
  record: IssueSummary,
): Omit<Issue, "description"> {
  const geometry = JSON.parse(record.geometry) as Issue["geometry"];
  return { ...record, geometry } as Omit<Issue, "description">;
}
