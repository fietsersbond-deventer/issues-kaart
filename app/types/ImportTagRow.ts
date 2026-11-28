/** One value of the tag field in the import wizard and the tags chosen for it. */
export type ImportTagRow = {
  value: string;
  count: number;
  /** Existing tags or new tag names; empty means no tags. */
  tags: string[];
  /** Most common color of these features in the file, if any. */
  sourceColor?: string;
  /** URL of the most common icon of these features, if any. */
  sourceIcon?: string;
};
