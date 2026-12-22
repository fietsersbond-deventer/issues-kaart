import { requireAdminSession } from "~~/server/utils/requireAdminSession";
import { getDb } from "~~/server/utils/db";
import { sectionsOpenToUsers } from "~~/server/utils/sectionsOpenToUsers";
import { ADMIN_SECTIONS, isAdminSection } from "~~/shared/utils/adminSections";

/**
 * Zet precies de meegegeven beheeronderdelen open voor gewone gebruikers.
 * Alleen een superadmin mag dat.
 */
export default defineEventHandler(async (event) => {
  requireAdminSession(event);
  if (event.context.user?.role !== "superadmin") {
    throw createError({
      statusCode: 403,
      message: "Alleen een superadmin kan de toegang instellen",
    });
  }

  const { openToUsers } = await readBody(event);
  if (!Array.isArray(openToUsers) || !openToUsers.every(isAdminSection)) {
    throw createError({ statusCode: 400, message: "Onbekend onderdeel" });
  }

  // Upsert: een onderdeel zonder rij (nieuw, zonder migratie) wordt ook opgeslagen.
  const db = getDb();
  const save = db.prepare(
    `INSERT INTO admin_sections (section, open_to_users) VALUES (?, ?)
     ON CONFLICT(section) DO UPDATE SET open_to_users = excluded.open_to_users`,
  );
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const section of ADMIN_SECTIONS) {
      save.run(section, openToUsers.includes(section) ? 1 : 0);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return sectionsOpenToUsers();
});
