import { requireAdminSession } from "~~/server/utils/requireAdminSession";
import { getDb } from "~~/server/utils/db";
import { withTransaction } from "~~/server/utils/withTransaction";
import { countSuperadmins } from "~~/server/utils/countSuperadmins";
import { requireCanManageRole } from "~~/server/utils/requireCanManageRole";
import { revokeAllUserSessions } from "~~/server/utils/sessions";

export default defineEventHandler((event) => {
  requireAdminSession(event);

  const id = event.context.params?.id;

  if (!id) {
    throw createError({
      statusCode: 400,
      message: "User ID is required",
    });
  }

  const db = getDb();
  const user = db.prepare("SELECT role FROM users WHERE id = ?").get(id) as
    { role: string } | undefined;
  requireCanManageRole(event, user?.role);
  if (user?.role === "superadmin" && countSuperadmins() === 1) {
    throw createError({
      statusCode: 422,
      message: "De laatste superadmin kan niet worden verwijderd",
    });
  }
  const result = withTransaction(db, () => {
    // Verbreekt ook de live verbindingen. De resetlinks verdwijnen vanzelf
    // (ON DELETE CASCADE).
    revokeAllUserSessions(Number(id));
    return db.prepare("DELETE FROM users WHERE id = ?").run(id);
  });
  if (result.changes === 0) {
    throw createError({
      statusCode: 500,
      message: "Failed to delete user",
    });
  }
  return { success: true };
});
