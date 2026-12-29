import { requireSectionAccess } from "~~/server/utils/requireSectionAccess";
import { emitEvent } from "~~/server/utils/serverEvents";
import type { CategoryRow } from "~~/shared/types/CategoryRow";
import type { CategoryUpdate } from "~~/shared/types/Category";
import { getDb } from "~~/server/utils/db";
import { sanitizeDescriptionHtml } from "~~/shared/utils/sanitizeDescriptionOptions";
import { toCategoryType } from "~~/server/utils/typeConversions";
import { toCategoryColor } from "~~/shared/utils/categoryColors";

export default defineEventHandler(async (event) => {
  requireSectionAccess(event, "categories");

  const id = getRouterParam(event, "id");
  if (!id) {
    throw createError({
      statusCode: 400,
      message: "Category ID is required",
    });
  }

  const updates = await readBody<CategoryUpdate>(event);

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
      .prepare("SELECT color FROM categories WHERE id = ?")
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
  if (updates.icon !== undefined) {
    updateFields.push(`icon = ?`);
    values.push(updates.icon);
  }
  if (updates.icon_data_url !== undefined) {
    updateFields.push(`icon_data_url = ?`);
    values.push(updates.icon_data_url);
  }

  if (updateFields.length === 0) {
    throw createError({
      statusCode: 400,
      message: "No valid fields to update",
    });
  }

  // Add the ID as the last parameter
  values.push(id);

  const updateStmt = db.prepare(
    `UPDATE categories SET ${updateFields.join(", ")} WHERE id = ?`,
  );
  const result = updateStmt.run(...values);
  if (result.changes === 0) {
    throw createError({
      statusCode: 404,
      message: `Category with ID ${id} not found or not updated`,
    });
  }
  const selectStmt = db.prepare(
    "SELECT id, name, description, color, icon, icon_data_url, created_at FROM categories WHERE id = ?",
  );
  const row = selectStmt.get(id);
  if (!row) {
    throw createError({
      statusCode: 404,
      message: `Category with ID ${id} not found after update`,
    });
  }
  emitEvent("categories:changed");
  return toCategoryType(row as unknown as CategoryRow);
});
