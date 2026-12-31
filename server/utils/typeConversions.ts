import type { SanitizedHTML } from "~~/shared/types/SanitizedHTML";
import { sanitizeDescriptionHtml } from "~~/shared/utils/sanitizeDescriptionOptions";

/**
 * Converts a database category row to a Category object with SanitizedHTML description.
 * Re-sanitizes the description to ensure it's always safe, even if old data was stored
 * before sanitization rules were in place.
 */
export function toCategoryType(row: {
  id: number;
  name: string;
  description: string;
  color: string;
  icon?: string | null;
  icon_data_url?: string | null;
  created_at: string;
}): {
  id: number;
  name: string;
  description: SanitizedHTML;
  color: string;
  icon?: string | null;
  icon_data_url?: string | null;
  created_at: string;
} {
  return {
    ...row,
    description: sanitizeDescriptionHtml(row.description),
  };
}

/**
 * Converts database tag row to a Tag object with SanitizedHTML description.
 * Re-sanitizes the description to ensure it's always safe, even if old data was stored
 * before sanitization rules were in place.
 */
export function toTagType(row: {
  id: number;
  tag: string;
  label: string | null;
  description: string | null;
  icon: string | null;
  internal: number;
}): {
  id: number;
  tag: string;
  label: string | null;
  description: SanitizedHTML | null;
  icon: string | null;
  internal: boolean;
} {
  return {
    ...row,
    internal: Boolean(row.internal),
    label: row.label ?? row.tag,
    description: row.description
      ? sanitizeDescriptionHtml(row.description)
      : null,
  };
}
