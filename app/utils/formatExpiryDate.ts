/** Toont tot wanneer een link geldig is. */
export function formatExpiryDate(date: string): string {
  return new Date(date).toLocaleString("nl-NL", {
    dateStyle: "short",
    timeStyle: "short",
  });
}
