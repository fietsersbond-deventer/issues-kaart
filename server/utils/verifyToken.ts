import * as jose from "jose";
import type { SessionUser } from "../database/schema";
import { appUrl } from "./appUrl";
import { getDb } from "./db";
const JWT_SECRET = process.env.NUXT_JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error("JWT geheim is niet geconfigureerd");
}

/**
 * Controleert het toegangstoken en geeft de gebruiker terug zoals die nu in de
 * database staat. Het token is uren geldig: zo geldt een andere rol of naam
 * meteen, en werkt het token van een verwijderde gebruiker niet meer.
 */
export async function verifyToken(token: string): Promise<SessionUser> {
  if (!JWT_SECRET) {
    throw new Error("JWT geheim is niet geconfigureerd");
  }
  try {
    const secret = new TextEncoder().encode(JWT_SECRET);
    const { payload } = await jose.jwtVerify(token, secret, {
      issuer: appUrl(),
      audience: appUrl(),
    });
    const user = getDb()
      .prepare("SELECT id, username, name, role FROM users WHERE id = ?")
      .get(Number(payload.id)) as SessionUser | undefined;
    if (!user) {
      throw new Error("Gebruiker van het token bestaat niet meer");
    }
    return { ...user };
  } catch (err) {
    if (err instanceof jose.errors.JWTExpired) {
      const error = new Error("Token is verlopen");
      error.name = "TokenExpiredError";
      throw error;
    }
    console.error("Token verificatie mislukt:", err);
    throw err;
  }
}
