import type { SanitizedHTML } from "./SanitizedHTML";

export type Category = {
  id: number;
  name: string;
  color: string;
  description: SanitizedHTML;
  created_at: string | Date;
  icon?: string; // Material Design Icon name (e.g., 'mdi-bicycle')
  icon_data_url?: string; // Pre-generated canvas data URL for map rendering
};

/** Een wijziging van een categorie: `null` wist het icoon, weglaten behoudt het. */
export type CategoryUpdate = Partial<
  Pick<Category, "name" | "description" | "color">
> & {
  icon?: string | null;
  icon_data_url?: string | null;
};
