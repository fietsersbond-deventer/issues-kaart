// Tellen wat een bulkwijziging verandert. Categorieën zijn hier alleen nummers.
import { describe, expect, it } from "vitest";
import { summarizeBulkChanges } from "../../app/utils/summarizeBulkChanges";

const NO_CHANGES = { categoryId: null, addTags: [], removeTags: [] };

const issues = [
  { id: 1, category_id: 10, tags: ["import"] },
  { id: 2, category_id: 20, tags: ["import", "route"] },
  { id: 3, category_id: 20, tags: [] },
  { id: 4, category_id: null, tags: ["route"] },
];

/** Een onderwerp met `count` tags: t1, t2, enzovoort. */
function issueWithTags(count: number) {
  const tags = Array.from({ length: count }, (_, index) => `t${index + 1}`);
  return { id: 1, category_id: 10, tags };
}

describe("summarizeBulkChanges", () => {
  it("telt per huidige categorie, de grootste eerst, ook wat al goed staat", () => {
    const summary = summarizeBulkChanges(issues, {
      ...NO_CHANGES,
      categoryId: 10,
    });
    expect(summary.categories).toEqual([
      { from: 20, count: 2 },
      { from: 10, count: 1 },
      { from: null, count: 1 },
    ]);
    // Onderwerp 1 heeft categorie 10 al.
    expect(summary.changedIds).toEqual([2, 3, 4]);
  });

  it("telt wie een tag krijgt en wie hem al heeft", () => {
    const summary = summarizeBulkChanges(issues, {
      ...NO_CHANGES,
      addTags: ["route"],
    });
    expect(summary.addedTags).toEqual([{ tag: "route", count: 2, already: 2 }]);
    expect(summary.changedIds).toEqual([1, 3]);
    expect(summary.categories).toEqual([]);
  });

  it("telt alleen onderwerpen die de te verwijderen tag hebben", () => {
    const summary = summarizeBulkChanges(issues, {
      ...NO_CHANGES,
      removeTags: ["import"],
    });
    expect(summary.removedTags).toEqual([{ tag: "import", count: 2 }]);
    expect(summary.changedIds).toEqual([1, 2]);
  });

  it("vergelijkt een getypte tag in de vorm waarin de server hem opslaat", () => {
    const summary = summarizeBulkChanges(issues, {
      ...NO_CHANGES,
      addTags: ["Route", "route "],
    });
    expect(summary.addedTags).toEqual([{ tag: "route", count: 2, already: 2 }]);
  });

  it("houdt een tag die zowel erbij komt als weg moet", () => {
    const summary = summarizeBulkChanges(issues, {
      ...NO_CHANGES,
      addTags: ["route"],
      removeTags: ["route"],
    });
    expect(summary.removedTags).toEqual([]);
    expect(summary.changedIds).toEqual([1, 3]);
  });

  // Het maximum is 10 tags.
  it.each([
    { result: "10 tags", current: 9, removeTags: [], tooManyTags: 0 },
    { result: "11 tags", current: 10, removeTags: [], tooManyTags: 1 },
    {
      result: "10 tags na verwijderen",
      current: 10,
      removeTags: ["t1"],
      tooManyTags: 0,
    },
  ])(
    "telt $tooManyTags onderwerpen met te veel tags bij $result",
    ({ current, removeTags, tooManyTags }) => {
      const summary = summarizeBulkChanges([issueWithTags(current)], {
        ...NO_CHANGES,
        addTags: ["new"],
        removeTags,
      });
      expect(summary.tooManyTags).toBe(tooManyTags);
    },
  );
});
