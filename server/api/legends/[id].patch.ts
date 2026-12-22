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

  const id = getRouterParam(event, "id");
  if (!id) {
    throw createError({
      statusCode: 400,
      message: "Legend ID is required",
    });
  }

  const updates = await readBody<Partial<Legend>>(event);

  // Check if any valid fields are being updated
  if (Object.keys(updates).length === 0) {
    throw createError({
      statusCode: 400,
      message: "No valid fields to update",
    });
  }

  // Build the SQL update statement dynamically based on provided fields
  const updateFields: string[] = [];
  const values: (string | null)[] = [];

  if (updates.name !== undefined) {
    updateFields.push(`name = ?`);
    values.push(updates.name);
  }
  if (updates.description !== undefined) {
    updateFields.push(`description = ?`);
    values.push(
      updates.description?.trim()
        ? sanitizeDescriptionHtml(updates.description)
        : null,
    );
  }
  const db = getDb();
  if (updates.color !== undefined) {
    const allowedColor = toCategoryColor(updates.color);
    // Categories from before the palette may keep their color unchanged.
    const current = db
      .prepare("SELECT color FROM legend WHERE id = ?")
      .get(id) as { color: string } | undefined;
    if (!allowedColor && updates.color !== current?.color) {
      throw createError({
        statusCode: 400,
        message: "Color must be one of the category palette colors",
      });
    }
    updateFields.push(`color = ?`);
    values.push(allowedColor ?? updates.color);
  }
  updateFields.push(`icon = ?`);
  if (updates.icon !== undefined) {
    values.push(updates.icon);
  } else {
    values.push(null);
  }
  updateFields.push(`icon_data_url = ?`);
  if (updates.icon_data_url !== undefined) {
    values.push(updates.icon_data_url);
  } else {
    values.push(null);
  }

  // Add the ID as the last parameter
  values.push(id);

  const updateStmt = db.prepare(
    `UPDATE legend SET ${updateFields.join(", ")} WHERE id = ?`,
  );
  const result = updateStmt.run(...values);
  if (result.changes === 0) {
    throw createError({
      statusCode: 404,
      message: `Legend item with ID ${id} not found or not updated`,
    });
  }
  const selectStmt = db.prepare(
    "SELECT id, name, description, color, icon, icon_data_url, created_at FROM legend WHERE id = ?",
  );
  const row = selectStmt.get(id);
  if (!row) {
    throw createError({
      statusCode: 404,
      message: `Legend item with ID ${id} not found after update`,
    });
  }
  emitEvent("categories:changed");
  return toLegendType(row as unknown as LegendRow);
});
