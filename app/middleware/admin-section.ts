import { ADMIN_SECTIONS } from "~~/shared/utils/adminSections";
import { ADMIN_SECTION_MENU } from "~/utils/adminSectionMenu";

/**
 * Een gewone gebruiker komt alleen op de beheeronderdelen die een superadmin
 * open heeft gezet; anders gaat hij naar het eerste onderdeel dat wel open
 * staat, of zonder open onderdelen naar de startpagina. De globale middleware
 * admin-sections heeft de onderdelen dan al opgehaald.
 */
export default defineNuxtRouteMiddleware((to) => {
  const { isAdmin } = useRoles();
  if (isAdmin.value) {
    return to.path === "/admin"
      ? ADMIN_SECTION_MENU.categories.path
      : undefined;
  }

  const section = ADMIN_SECTIONS.find(
    (each) => ADMIN_SECTION_MENU[each].path === to.path,
  );
  const { available } = useAdminSections();
  if (section && available.value.includes(section)) return;
  const [first] = available.value;
  return first ? ADMIN_SECTION_MENU[first].path : "/";
});
