import { requireSectionAccess } from "~~/server/utils/requireSectionAccess";
import { emitEvent } from "~~/server/utils/serverEvents";
import type { LegendRow } from "~~/shared/types/LegendRow";
import type { Legend } from "~~/server/database/schema";
import { getDb } from "~~/server/utils/db";
import { sanitizeDescriptionHtml } from "~~/shared/utils/sanitizeDescriptionOptions";
import { toLegendType } from "~~/server/utils/typeConversions";
import { toCategoryColor } from "~~/shared/utils/categoryColors";

export default defineEventHandler(async (event) => {
  requireSectionAccess(event, "legends");

  const { name, description, color, icon, icon_data_url } =
    await readBody<Partial<Legend>>(event);

  const allowedColor = toCategoryColor(color);
  if (!name || !allowedColor) {
    throw createError({
      statusCode: 400,
      message: "Name and a color from the category palette are required",
    });
  }

  const db = getDb();
  const insertStmt = db.prepare(
    "INSERT INTO legend (name, description, color, icon, icon_data_url) VALUES (?, ?, ?, ?, ?)",
  );
  const result = insertStmt.run(
    name,
    description?.trim() ? sanitizeDescriptionHtml(description) : null,
    allowedColor,
    icon || null,
    icon_data_url || null,
  );
  const selectStmt = db.prepare(
    "SELECT id, name, description, color, icon, icon_data_url, created_at FROM legend WHERE id = ?",
  );
  const row = selectStmt.get(result.lastInsertRowid);
  if (!row) {
    throw createError({
      statusCode: 500,
      message: "Failed to fetch created legend item",
    });
  }
  emitEvent("categories:changed");
  return toLegendType(row as unknown as LegendRow);
});
