import { requireSectionAccess } from "~~/server/utils/requireSectionAccess";
import { getDb } from "~~/server/utils/db";

/** De id's van de categorieën die in gebruik zijn; die zijn niet te verwijderen. */
export default defineEventHandler((event): number[] => {
  requireSectionAccess(event, "categories");

  const rows = getDb()
    .prepare("SELECT DISTINCT category_id AS id FROM issues ORDER BY id")
    .all() as { id: number }[];
  return rows.map((row) => row.id);
});
