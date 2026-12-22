import type { AdminSection } from "~~/shared/utils/adminSections";

/** Titel, icoon en pad van elk beheeronderdeel. */
export const ADMIN_SECTION_MENU: Record<
  AdminSection,
  { title: string; icon: string; path: string }
> = {
  legends: {
    title: "Categorieën",
    icon: "mdi-palette",
    path: "/admin/legends",
  },
  tags: { title: "Tags", icon: "mdi-tag", path: "/admin/tags" },
  texts: { title: "Teksten", icon: "mdi-text", path: "/admin/texts" },
  import: {
    title: "Importeren",
    icon: "mdi-file-import",
    path: "/admin/import",
  },
};
