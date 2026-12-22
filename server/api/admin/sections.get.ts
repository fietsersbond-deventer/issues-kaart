import { sectionsOpenToUsers } from "~~/server/utils/sectionsOpenToUsers";

/** De beheeronderdelen die gewone gebruikers mogen gebruiken. */
export default defineEventHandler(async (event) => {
  await requireUserSession(event);
  return sectionsOpenToUsers();
});
