import type { AdminSection } from "~~/shared/utils/adminSections";

/** Titel en icoon van elk beheeronderdeel, in de volgorde van het menu. */
export const ADMIN_SECTION_MENU: Record<
  AdminSection,
  { title: string; icon: string }
> = {
  legends: { title: "Categorieën", icon: "mdi-palette" },
  tags: { title: "Tags", icon: "mdi-tag" },
  texts: { title: "Teksten", icon: "mdi-text" },
  import: { title: "Importeren", icon: "mdi-file-import" },
};
