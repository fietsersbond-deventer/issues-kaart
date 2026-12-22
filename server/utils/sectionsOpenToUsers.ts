import { getDb } from "~~/server/utils/db";
import type { AdminSection } from "~~/shared/utils/adminSections";

export function sectionsOpenToUsers(): AdminSection[] {
  const rows = getDb()
    .prepare(
      "SELECT section FROM admin_sections WHERE open_to_users = 1 ORDER BY section",
    )
    .all() as { section: AdminSection }[];
  return rows.map((row) => row.section);
}
