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

  const update = getDb().prepare(
    "UPDATE admin_sections SET open_to_users = ? WHERE section = ?",
  );
  for (const section of ADMIN_SECTIONS) {
    update.run(openToUsers.includes(section) ? 1 : 0, section);
  }
  return sectionsOpenToUsers();
});
