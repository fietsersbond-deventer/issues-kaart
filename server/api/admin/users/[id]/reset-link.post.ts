import { requireAdminSession } from "~~/server/utils/requireUserSession";
import { getDb } from "~~/server/utils/db";
import {
  ADMIN_LINK_VALID_DAYS,
  createPasswordResetToken,
  passwordResetLink,
  trySendPasswordResetMail,
} from "~~/server/utils/passwordResetTokens";

/**
 * Maakt een nieuwe link om het wachtwoord in te stellen en mailt die naar de
 * gebruiker. Alleen de hash wordt bewaard, dus de link komt alleen hier terug:
 * de admin kan hem doorsturen als de mail niet aankomt. Een eerdere link
 * vervalt.
 */
export default defineEventHandler(async (event) => {
  requireAdminSession(event);

  const id = event.context.params?.id;
  if (!id) {
    throw createError({
      statusCode: 400,
      message: "User ID is required",
    });
  }

  const user = getDb()
    .prepare("SELECT id, username, name FROM users WHERE id = ?")
    .get(id) as
    { id: number; username: string; name: string | null } | undefined;
  if (!user) {
    throw createError({
      statusCode: 404,
      message: "User not found",
    });
  }

  const { token, expiresAt } = createPasswordResetToken(
    user.id,
    ADMIN_LINK_VALID_DAYS,
  );
  const resetLink = passwordResetLink(token);
  const mailSent = await trySendPasswordResetMail(user, resetLink, {
    validDays: ADMIN_LINK_VALID_DAYS,
    invitation: false,
  });

  return { resetLink, expiresAt, mailSent };
});
