import { sectionsOpenToUsers } from "~~/server/utils/sectionsOpenToUsers";

export default defineEventHandler(async (event) => {
  await requireUserSession(event);
  return sectionsOpenToUsers();
});
