import type { AdminSection } from "~~/shared/utils/adminSections";

/**
 * Een gewone gebruiker komt alleen op de beheeronderdelen die een superadmin
 * open heeft gezet; anders gaat hij naar het eerste onderdeel dat wel open
 * staat, of zonder open onderdelen naar de startpagina. De globale middleware
 * admin-sections heeft de onderdelen dan al opgehaald.
 */
export default defineNuxtRouteMiddleware((to) => {
  const section = to.path.split("/")[2];
  const { isAdmin } = useRoles();
  if (isAdmin.value) return section ? undefined : "/admin/legends";

  const { available } = useAdminSections();
  if (available.value.includes(section as AdminSection)) return;
  return available.value.length ? `/admin/${available.value[0]}` : "/";
});
