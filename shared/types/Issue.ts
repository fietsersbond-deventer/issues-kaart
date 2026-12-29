import type { LineString, Point, Polygon } from "geojson";
import type { Category } from "./Category";

export type BaseIssue = {
  title: string;
  slug?: string;
  category_id: number;
  category: Category;
  tags: string[];
};

/**
 * Existing issue from database
 */
export type Issue = BaseIssue & {
  id: number;
  slug: string;
  description: string;
  geometry: Point | Polygon | LineString;
  // SQLite UTC timestamps ("YYYY-MM-DD HH:MM:SS"); see parseDbTimestamp
  created_at: string;
  // last change, or created_at when the issue was never changed
  updated_at: string;
  imageUrl: string | null; // URL path to image endpoint if issue has image
};

/**
 * An issue as the server reads it from the database: geometry as GeoJSON
 * text and only the category ID. Clients parse and enrich it.
 */
export type IssueRecord = Omit<Issue, "geometry" | "category"> & {
  geometry: string;
};

/** An IssueRecord as sent to every client: without the photos in the description. */
export type IssueSummary = Omit<IssueRecord, "description">;

export type NewIssue = Omit<
  Issue,
  | "id"
  | "slug"
  | "created_at"
  | "updated_at"
  | "imageUrl"
  | "geometry"
  | "category_id"
  | "category"
> &
  Partial<Pick<Issue, "category_id" | "category">> & {
    slug?: string;
    id?: never;
    imageUrl?: never;
    geometry?: Issue["geometry"] | null;
  };

export type MapIssue = Pick<
  Issue,
  | "id"
  | "slug"
  | "title"
  | "geometry"
  | "category"
  | "category_id"
  | "imageUrl"
  | "tags"
>;
export type ExistingIssue = Issue;

export type AdminListIssue = Pick<
  Issue,
  "id" | "slug" | "title" | "category_id" | "category" | "created_at"
>;

export type MapIssueFields = "id,slug,title,category_id,geometry,imageUrl,tags";
export type AdminIssueFields = "id,slug,title,category_id,created_at";
export type FullIssueFields =
  "id,slug,title,description,category_id,geometry,created_at,imageUrl,tags";

export type ParseFields<T extends string> =
  T extends `${infer Field},${infer Rest}`
    ? (Field extends keyof Issue ? Field : never) | ParseFields<Rest>
    : T extends keyof Issue
      ? T
      : never;

export type IssueWithFields<T extends string> = Pick<Issue, ParseFields<T>>;

export function isExistingIssue<T extends { id?: number }>(
  issue?: T | null,
): issue is T & { id: number } {
  if (!issue) return false;
  return "id" in issue;
}

export function isNewIssue(
  issue: Issue | MapIssue | NewIssue,
): issue is NewIssue {
  return !("id" in issue);
}

/** An issue as returned by /api/issues/print */
export type PrintIssue = Pick<
  Issue,
  | "id"
  | "slug"
  | "title"
  | "category_id"
  | "geometry"
  | "tags"
  | "imageUrl"
  | "updated_at"
> & {
  /** Start of the description as plain text */
  excerpt: string;
  /** The most recent comment that is not deleted, or null without comments. */
  lastComment: PrintComment | null;
};

export type PrintComment = {
  /** Start of the comment as plain text; empty for e.g. only an image. */
  excerpt: string;
  author_name: string | null;
  created_at: string;
  /** Number of comments on the issue that are not deleted. */
  count: number;
};
