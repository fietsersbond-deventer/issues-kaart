import type { Issue, IssueRecord } from "../types/Issue";

/**
 * Turns an issue from a server notification into an Issue: parses the
 * geometry. The caller still adds the legend from the categories store.
 */
export function parseIssueRecord(record: IssueRecord): Issue {
  const geometry = JSON.parse(record.geometry) as Issue["geometry"];
  return { ...record, geometry } as Issue;
}
