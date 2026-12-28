import type { SessionUser } from "~~/server/database/schema";

/** De naam van de gebruiker in meldingen aan andere gebruikers. */
export function getUserDisplayName(
  user: Pick<SessionUser, "name" | "username"> | null | undefined,
): string {
  return user?.name || user?.username || "Onbekend";
}
