import type { SanitizedHTML } from "~~/shared/types/SanitizedHTML";

export type User = {
  id: number;
  username: string;
  name: string | null;
  role: string;
  password_hash: string;
  created_at: Date;
};

/** De ingelogde gebruiker van een request of WebSocket-verbinding. */
export type SessionUser = Pick<User, "id" | "username" | "name" | "role">;

export type Legend = {
  id: number;
  name: string;
  description: SanitizedHTML;
  color: string;
  created_at: Date;
  usage_count: number;
  used_by_issues: Array<{ id: number; title: string }>;
  icon?: string; // Material Design Icon name (e.g., 'mdi-bicycle')
  icon_data_url?: string; // Pre-generated canvas data URL for map rendering
};

export type Issue = {
  id: number;
  slug: string;
  title: string;
  description: string;
  plain_text: string; // description with HTML/images stripped, kept in sync for search
  legend_id: number | null;
  geometry: string; // GeoJSON stored as string
  created_at: Date;
  updated_by_user_id: number | null;
  updated_at: string | null;
};

export type TextType = "plain" | "rich" | "url";

export type TextEntry = {
  key: string;
  text: string;
  text_type: TextType;
  updated_by_user_id: number | null;
  created_at: string;
  updated_at: string;
};
