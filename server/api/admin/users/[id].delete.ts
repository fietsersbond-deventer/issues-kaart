import { requireAdminSession } from "~~/server/utils/requireAdminSession";
import { getDb } from "~~/server/utils/db";
import { countAdmins } from "~~/server/utils/countAdmins";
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

  // SQLite dwingt de ON DELETE CASCADE van de tokentabellen niet af
  // (foreign_keys staat uit), dus sessies en resetlinks gaan hier expliciet weg.
  const db = getDb();
  const user = db.prepare("SELECT role FROM users WHERE id = ?").get(id) as
    { role: string } | undefined;
  if (user?.role === "admin" && countAdmins() === 1) {
    throw createError({
      statusCode: 422,
      message: "De laatste admin kan niet worden verwijderd",
    });
  }
  db.exec("BEGIN IMMEDIATE");
  let result;
  try {
    revokeAllUserSessions(Number(id));
    db.prepare("DELETE FROM password_reset_tokens WHERE user_id = ?").run(id);
    result = db.prepare("DELETE FROM users WHERE id = ?").run(id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  if (result.changes === 0) {
    throw createError({
      statusCode: 500,
      message: "Failed to delete user",
    });
  }
  return { success: true };
});
