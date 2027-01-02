import type { SanitizedHTML } from "~~/shared/types/SanitizedHTML";
import type { Tag } from "~~/shared/types/Tag";
import type { TagRow } from "~~/shared/types/TagRow";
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
export function toTagType(row: TagRow): Tag {
  return {
    ...row,
    internal: Boolean(row.internal),
    label: row.label ?? row.tag,
    description: row.description
      ? sanitizeDescriptionHtml(row.description)
      : null,
  };
}
