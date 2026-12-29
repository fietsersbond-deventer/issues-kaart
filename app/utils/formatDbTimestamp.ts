import { parseDbTimestamp } from "./parseDbTimestamp";

/**
 * Shows a database timestamp in Dutch time; empty for missing or invalid
 * values. The fixed time zone keeps server and client rendering the same.
 */
export function formatDbTimestamp(
  value: string | null | undefined,
  options: Pick<Intl.DateTimeFormatOptions, "dateStyle" | "timeStyle">,
) {
  const timestamp = parseDbTimestamp(value);
  if (!timestamp) return "";
  return new Intl.DateTimeFormat("nl-NL", {
    ...options,
    timeZone: "Europe/Amsterdam",
  }).format(timestamp);
}
