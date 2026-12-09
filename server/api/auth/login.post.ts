import bcrypt from "bcryptjs";
import type { User } from "~~/server/database/schema";
import {
  generateAccessToken,
  generateRefreshToken,
} from "../../utils/tokenUtils";
import { getDb } from "~~/server/utils/db";

/** Zelfde kostfactor als de opgeslagen hashes, voor logins zonder bruikbare hash. */
const DUMMY_HASH = bcrypt.hashSync("no-user-has-this-password", 10);

export default defineEventHandler(async (event) => {
  const db = getDb();
  const { username, password } = await readBody(event);

  if (!username || !password) {
    throw createError({
      statusCode: 400,
      message: "Gebruikersnaam en wachtwoord zijn verplicht",
    });
  }

  const user = db
    .prepare(
      "SELECT id, username, name, role, password_hash FROM users WHERE username = ?",
    )
    .get(username);

  // Ook zonder bruikbare hash (onbekende gebruiker, of een nieuwe gebruiker
  // zonder wachtwoord) draait bcrypt, zodat de responstijd niet verraadt
  // welke gebruikersnamen bestaan.
  const storedHash =
    typeof user?.password_hash === "string" &&
    user.password_hash.startsWith("$2")
      ? user.password_hash
      : undefined;
  const passwordMatches = await bcrypt.compare(
    String(password),
    storedHash ?? DUMMY_HASH,
  );

  if (!user || !storedHash || !passwordMatches) {
    console.log("Invalid password for username:", username);
    throw createError({
      statusCode: 401,
      message: "Ongeldige inloggegevens",
    });
  }

  try {
    // Create access token and refresh token
    const [accessToken, refreshToken] = await Promise.all([
      generateAccessToken(user as Omit<User, "created_at" | "password_hash">),
      generateRefreshToken(user.id as number),
    ]);

    return {
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
      },
      token: accessToken,
      refreshToken: refreshToken,
    };
  } catch (error) {
    console.error("Error creating JWT:", error);
    throw createError({
      statusCode: 500,
      message: "Interne serverfout",
    });
  }
});
