import { MAX_TAGS_PER_ISSUE } from "~~/shared/utils/maxTagsPerIssue";
import { normalizeTagSlug } from "~~/shared/utils/slug";

/** Wat er van een onderwerp nodig is om de wijziging te tellen. */
export type BulkEditIssue = {
  id: number;
  category_id: number | null;
  tags: string[];
};

/** Zonder `categoryId` blijft de categorie zoals die is. */
export type BulkChanges = {
  categoryId: number | null;
  addTags: string[];
  removeTags: string[];
};

export type BulkChangeSummary = {
  /** De onderwerpen waaraan echt iets verandert. */
  changedIds: number[];
  /** Per huidige categorie het aantal onderwerpen, de grootste eerst. */
  categories: { from: number | null; count: number }[];
  /** `count` krijgt de tag, `already` heeft hem al. */
  addedTags: { tag: string; count: number; already: number }[];
  removedTags: { tag: string; count: number }[];
  /** Aantal onderwerpen dat boven het maximum aantal tags uitkomt. */
  tooManyTags: number;
};

/**
 * Telt wat een bulkwijziging verandert, met dezelfde regels als de server: een
 * tag die zowel weg moet als erbij komt, blijft.
 */
export function summarizeBulkChanges(
  issues: BulkEditIssue[],
  changes: BulkChanges,
): BulkChangeSummary {
  const addTags = [...new Set(changes.addTags.map(normalizeTagSlug))].filter(
    Boolean,
  );
  const removeTags = changes.removeTags.filter((tag) => !addTags.includes(tag));
  const { categoryId } = changes;

  const countWithTag = (tag: string) =>
    issues.filter((issue) => issue.tags.includes(tag)).length;
  const changesCategory = (issue: BulkEditIssue) =>
    categoryId !== null && issue.category_id !== categoryId;
  const missingTags = (issue: BulkEditIssue) =>
    addTags.filter((tag) => !issue.tags.includes(tag));
  const tagsToRemove = (issue: BulkEditIssue) =>
    issue.tags.filter((tag) => removeTags.includes(tag));

  const countByCategory = new Map<number | null, number>();
  if (categoryId !== null) {
    for (const { category_id } of issues) {
      countByCategory.set(
        category_id,
        (countByCategory.get(category_id) ?? 0) + 1,
      );
    }
  }

  return {
    changedIds: issues
      .filter(
        (issue) =>
          changesCategory(issue) ||
          missingTags(issue).length > 0 ||
          tagsToRemove(issue).length > 0,
      )
      .map((issue) => issue.id),
    categories: [...countByCategory]
      .map(([from, count]) => ({ from, count }))
      .sort((a, b) => b.count - a.count),
    addedTags: addTags.map((tag) => {
      const already = countWithTag(tag);
      return { tag, count: issues.length - already, already };
    }),
    removedTags: removeTags.map((tag) => ({ tag, count: countWithTag(tag) })),
    tooManyTags: issues.filter(
      (issue) =>
        issue.tags.length -
          tagsToRemove(issue).length +
          missingTags(issue).length >
        MAX_TAGS_PER_ISSUE,
    ).length,
  };
}
