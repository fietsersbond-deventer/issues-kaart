import { testPassword } from "~~/server/utils/testPassword";
import { findPasswordResetUserId } from "~~/server/utils/passwordResetTokens";

/**
 * Wachtwoordsterkte tijdens het typen van een nieuw wachtwoord. Alleen met een
 * geldige resetlink: dat is de enige plek waar dit gebruikt wordt, en de
 * controle is te zwaar om voor iedereen open te laten.
 */
export default defineEventHandler(async (event) => {
  const { password, token } = await readBody(event);

  if (!password) {
    throw createError({
      statusCode: 400,
      message: "Password is required",
    });
  }

  if (findPasswordResetUserId(token) === undefined) {
    throw createError({
      statusCode: 401,
      message: "Invalid or expired token",
    });
  }

  return testPassword(password);
});
