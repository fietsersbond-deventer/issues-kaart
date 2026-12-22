/** Haalt de beheeronderdelen van de ingelogde gebruiker op, één keer. */
export default defineNuxtRouteMiddleware(async () => {
  await useAdminSections().load();
});
