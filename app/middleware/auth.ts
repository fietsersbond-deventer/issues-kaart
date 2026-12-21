/**
 * Alleen voor ingelogde gebruikers. Anderen gaan naar de pagina's
 * navigateUnauthenticatedTo, of anders naar het inlogscherm, dat daarna
 * terugkeert.
 */
export default defineNuxtRouteMiddleware((to) => {
  const { loggedIn } = useUserSession();
  if (loggedIn.value) return;
  return navigateTo(
    to.meta.navigateUnauthenticatedTo ?? {
      path: "/login",
      query: { redirect: to.fullPath },
    },
  );
});
