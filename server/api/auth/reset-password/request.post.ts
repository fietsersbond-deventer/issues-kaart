import { getDb } from "~~/server/utils/db";
import {
  createPasswordResetToken,
  passwordResetLink,
  RESET_LINK_VALID_DAYS,
  trySendPasswordResetMail,
} from "~~/server/utils/passwordResetTokens";

export default defineEventHandler(async (event) => {
  const { email } = await readBody(event);

  if (!email) {
    throw createError({
      statusCode: 400,
      message: "Email is required",
    });
  }

  const user = getDb()
    .prepare("SELECT id, username, name FROM users WHERE username = ?")
    .get(email) as
    { id: number; username: string; name: string | null } | undefined;

  // If no user found, return success to prevent email enumeration
  if (!user) {
    return { success: true };
  }

  const { token } = createPasswordResetToken(user.id, RESET_LINK_VALID_DAYS);
  // Niet op de mail wachten: een trager antwoord of een fout zou verraden dat
  // dit account bestaat.
  void trySendPasswordResetMail(user, passwordResetLink(token), {
    validDays: RESET_LINK_VALID_DAYS,
    invitation: false,
  });

  return { success: true };
});
