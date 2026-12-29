/**
 * Database row type for category queries
 */

export interface CategoryRow {
  id: number;
  name: string;
  description: string;
  color: string;
  icon?: string | null;
  icon_data_url?: string | null;
  created_at: string;
}
