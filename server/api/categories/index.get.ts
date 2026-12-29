import type { CategoryRow } from "~~/shared/types/CategoryRow";
import { getDb } from "~~/server/utils/db";
import { toCategoryType } from "~~/server/utils/typeConversions";

export default defineEventHandler(() => {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT id, name, description, color, icon, icon_data_url, created_at FROM categories ORDER BY name ASC",
    )
    .all();
  return (rows as unknown as CategoryRow[]).map(toCategoryType);
});
