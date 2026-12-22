import { requireAdminSession } from "~~/server/utils/requireAdminSession";
import { getDb } from "~~/server/utils/db";
import { countSuperadmins } from "~~/server/utils/countSuperadmins";
import { requireCanManageRole } from "~~/server/utils/requireCanManageRole";
import { isUniqueConstraintError } from "~~/server/utils/isUniqueConstraintError";
import { revokeAllUserSessions } from "~~/server/utils/sessions";
import { isRole } from "~~/shared/utils/roles";

export default defineEventHandler(async (event) => {
  requireAdminSession(event);

  const id = event.context.params?.id;
  const { username, name, role } = await readBody(event);

  if (!id) {
    throw createError({
      statusCode: 400,
      message: "User ID is required",
    });
  }

  if (!username) {
    throw createError({
      statusCode: 400,
      message: "Username is required",
    });
  }

  if (!isRole(role)) {
    throw createError({ statusCode: 400, message: "Onbekende rol" });
  }

  const db = getDb();
  const before = db
    .prepare("SELECT username, role FROM users WHERE id = ?")
    .get(id) as { username: string; role: string } | undefined;
  requireCanManageRole(event, before?.role);
  requireCanManageRole(event, role);
  if (
    before?.role === "superadmin" &&
    role !== "superadmin" &&
    countSuperadmins() === 1
  ) {
    throw createError({
      statusCode: 422,
      message: "De laatste superadmin kan geen andere rol krijgen",
    });
  }
  try {
    const updateResult = db
      .prepare("UPDATE users SET username = ?, name = ?, role = ? WHERE id = ?")
      .run(username, name || null, role, id);
    if (updateResult.changes === 0) {
      throw createError({
        statusCode: 404,
        message: "User not found",
      });
    }
    const user = db
      .prepare(
        "SELECT id, username, name, role, created_at FROM users WHERE id = ?",
      )
      .get(id);
    if (!user) {
      throw new Error("User not found after update");
    }
    // Gebruikersnaam en rol staan in de sessie: na een wijziging logt de
    // gebruiker opnieuw in, zodat een teruggezette admin geen adminsessie houdt.
    if (before && (before.username !== username || before.role !== role)) {
      revokeAllUserSessions(Number(id));
    }
    return user;
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw createError({
        statusCode: 409,
        message: "Username already exists",
      });
    }
    throw error;
  }
});
