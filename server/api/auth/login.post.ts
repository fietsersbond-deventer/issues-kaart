import bcrypt from "bcryptjs";
import { createSession, revokeSession } from "~~/server/utils/sessions";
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

  const sessionUser = {
    id: Number(user.id),
    username: String(user.username),
    name: typeof user.name === "string" ? user.name : null,
    role: String(user.role),
  };
  // Een eerdere sessie in deze browser (bijv. van iemand anders) vervalt.
  const previous = (await getUserSession(event)).secure?.sessionToken;
  if (previous) revokeSession(previous);
  // Het token staat in het secure-deel: dat gaat nooit naar de browser.
  await replaceUserSession(event, {
    user: sessionUser,
    secure: { sessionToken: createSession(sessionUser.id) },
  });
  return { user: sessionUser };
});
