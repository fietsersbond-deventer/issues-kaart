import { requireAdminSession } from "~~/server/utils/requireAdminSession";
import { getDb } from "~~/server/utils/db";
import { isUniqueConstraintError } from "~~/server/utils/isUniqueConstraintError";
import { isRole } from "~~/shared/utils/roles";
import { requireCanManageRole } from "~~/server/utils/requireCanManageRole";
import {
  ADMIN_LINK_VALID_DAYS,
  createPasswordResetToken,
  NO_PASSWORD_HASH,
  passwordResetLink,
  trySendPasswordResetMail,
} from "~~/server/utils/passwordResetTokens";

/**
 * Maakt een gebruiker zonder wachtwoord. De gebruiker krijgt per mail een
 * link om er zelf een in te stellen. De link komt ook één keer terug, zodat de
 * admin hem kan doorsturen als de mail niet aankomt.
 */
export default defineEventHandler(async (event) => {
  requireAdminSession(event);

  const { username, name, role = "user" } = await readBody(event);

  if (!username) {
    throw createError({
      statusCode: 400,
      message: "Gebruikersnaam is verplicht",
    });
  }

  if (!isRole(role)) {
    throw createError({ statusCode: 400, message: "Onbekende rol" });
  }
  requireCanManageRole(event, role);

  const db = getDb();

  try {
    const result = db
      .prepare(
        "INSERT INTO users (username, password_hash, name, role) VALUES (?, ?, ?, ?)",
      )
      .run(username, NO_PASSWORD_HASH, name || null, role);
    const user = db
      .prepare(
        "SELECT id, username, name, role, created_at FROM users WHERE id = ?",
      )
      .get(result.lastInsertRowid) as
      { id: number; username: string; name: string | null } | undefined;
    if (!user) {
      throw new Error("User not found after insert");
    }

    const { token, expiresAt } = createPasswordResetToken(
      user.id,
      ADMIN_LINK_VALID_DAYS,
    );
    const resetLink = passwordResetLink(token);
    const mailSent = await trySendPasswordResetMail(user, resetLink, {
      validDays: ADMIN_LINK_VALID_DAYS,
      invitation: true,
    });

    return {
      ...user,
      reset_link_expires_at: expiresAt,
      resetLink,
      mailSent,
    };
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
