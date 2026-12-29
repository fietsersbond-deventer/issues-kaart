import { requireSectionAccess } from "~~/server/utils/requireSectionAccess";
import { emitEvent } from "~~/server/utils/serverEvents";
import { getDb } from "~~/server/utils/db";

export default defineEventHandler(async (event) => {
  requireSectionAccess(event, "categories");

  const id = getRouterParam(event, "id");
  if (!id) {
    throw createError({
      statusCode: 400,
      message: "Categorie-ID is verplicht",
    });
  }

  // Check if there are any issues using this category before trying to delete
  const db = getDb();
  const usedByIssues = db
    .prepare("SELECT id, title FROM issues WHERE category_id = ?")
    .all(id) as { id: number; title: string }[];

  if (usedByIssues.length > 0) {
    throw createError({
      statusCode: 400,
      message:
        "Deze categorie kan niet worden verwijderd omdat ze in gebruik is",
      data: { issues: usedByIssues },
    });
  }

  // If no issues are using it, we can delete the category
  const result = db.prepare("DELETE FROM categories WHERE id = ?").run(id);
  if (result.changes === 0) {
    throw createError({
      statusCode: 404,
      message: `Categorie met ID ${id} kon niet worden gevonden`,
    });
  }
  emitEvent("categories:changed");
  return { success: true };
});
