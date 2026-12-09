import bcrypt from "bcryptjs";
import { testPassword } from "~~/server/utils/testPassword";
import { getDb } from "~~/server/utils/db";
import {
  deletePasswordResetTokens,
  findPasswordResetUserId,
} from "~~/server/utils/passwordResetTokens";
import { revokeAllUserRefreshTokens } from "~~/server/utils/tokenUtils";

function hashPassword(password: string): string {
  const salt = bcrypt.genSaltSync(10);
  return bcrypt.hashSync(password, salt);
}

export default defineEventHandler(async (event) => {
  const { token, password } = await readBody(event);

  if (!token || !password) {
    throw createError({
      statusCode: 400,
      message: "Token and password are required",
    });
  }

  const { isStrong } = testPassword(password);

  if (!isStrong) {
    throw createError({
      statusCode: 400,
      message: "Wachtwoord is niet sterk genoeg",
    });
  }

  const userId = findPasswordResetUserId(token);
  if (userId === undefined) {
    throw createError({
      statusCode: 400,
      message: "Invalid or expired token",
    });
  }

  const passwordHash = hashPassword(password);

  // Een nieuw wachtwoord beëindigt alle bestaande sessies van de gebruiker.
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
      passwordHash,
      userId,
    );
    deletePasswordResetTokens(userId);
    revokeAllUserRefreshTokens(userId);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return { success: true };
});
