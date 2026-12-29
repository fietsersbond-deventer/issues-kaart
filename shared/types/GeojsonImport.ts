import type { FeatureCollection, LineString, Point, Polygon } from "geojson";

/** Geometries an issue can hold; multi-geometries are split into these. */
export type ImportGeometry = Point | LineString | Polygon;

export type ImportSettings = {
  /** Title for features without a value in `titleField`. */
  title: string;
  /** Plain text for features without a description of their own. */
  description?: string;
  titleField?: string;
  /** Field whose values decide the category; omitted means one category. */
  categoryField?: string;
  /** Field whose values decide the tags; may equal `categoryField`. */
  tagField?: string;
  /** Field taken over as (sanitized) HTML, e.g. a KML description. */
  htmlField?: string;
  /** Fields shown as heading + text in the description. */
  fields: string[];
};

export type CategoryTarget =
  { category_id: number } | { name: string; color: string };

/**
 * Category per category value. Values without an entry are not imported.
 * Without `categoryField` all features share the value "".
 */
export type CategoryMappings = Record<string, CategoryTarget>;

/**
 * Tags per value of `tagField`: existing tags or new tag names. Values
 * without an entry get no tags (besides the import tag).
 */
export type TagMappings = Record<string, string[]>;

export type ImportRequest = {
  geojson: FeatureCollection;
  settings: ImportSettings;
  mappings: CategoryMappings;
  tagMappings?: TagMappings;
  /** Original file name, used in the label of the import tag. */
  fileName?: string;
};

export type ImportResult = {
  issues: number;
  categories: number;
  /** Tag that marks all issues of this import. */
  tag: string;
  /** Saved issues with at least one image. */
  issuesWithImage: number;
  /** Images saved in descriptions (an image used twice counts twice). */
  images: number;
  /** Images removed by the HTML sanitizer; should be 0. */
  removedImages: number;
  /** Tags created by this import, besides the import tag. */
  newTags: number;
};

export type ImportField = {
  name: string;
  /** First non-empty value, as text, to help recognise the field. */
  sample: string;
};

export type CategoryValue = {
  value: string;
  count: number;
  /** Most common color of these features in the file, if any (#rrggbb). */
  color?: string;
  /** Most common icon of these features (URL or `kmz-file:` source). */
  icon?: string;
};

export type ImportIssue = {
  title: string;
  description: string;
  geometry: ImportGeometry;
  categoryValue: string;
  /** Value of `tagField` ("" without tag field). */
  tagValue: string;
};
