// @vitest-environment jsdom
//
// Onderwerpen die door de filters komen.
// Opzet: helpers/stateComposables.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { useSelectedIssues } from "../../app/composables/useSelectedIssues";
import { setupStateComposables } from "../helpers/stateComposables";

setupStateComposables();

describe("gefilterde onderwerpen", () => {
  // Onderwerp 1 (categorie 1) heeft de tags bike en safe, onderwerp 2
  // (categorie 2) alleen bike.
  const ISSUES = [
    { id: 1, category_id: 1, tags: ["bike", "safe"] },
    { id: 2, category_id: 2, tags: ["bike"] },
  ];
  const issues = ref(ISSUES);
  const selectedTags = ref<string[]>([]);
  const visibleCategoryIds = ref(new Set([1, 2]));
  const isShowingAllCategories = ref(true);

  beforeEach(() => {
    issues.value = ISSUES;
    selectedTags.value = [];
    visibleCategoryIds.value = new Set([1, 2]);
    isShowingAllCategories.value = true;
    vi.stubGlobal("storeToRefs", (value: unknown) => value);
    vi.stubGlobal("useIssues", () => ({ issues }));
    vi.stubGlobal("useTagFilters", () => ({ selectedTags }));
    vi.stubGlobal("useCategoryFilters", () => ({
      visibleCategoryIds,
      isShowingAllCategories,
    }));
  });

  function selectedIds() {
    return useSelectedIssues().selectedIssues.value.map((issue) => issue.id);
  }

  function showOnlyCategory(id: number) {
    isShowingAllCategories.value = false;
    visibleCategoryIds.value = new Set([id]);
  }

  it("zijn zonder filters alle onderwerpen", () => {
    expect(selectedIds()).toEqual([1, 2]);
  });

  it("hebben alle gekozen tags", () => {
    selectedTags.value = ["bike", "safe"];
    expect(selectedIds()).toEqual([1]);
  });

  it("vallen in een zichtbare categorie", () => {
    showOnlyCategory(2);
    expect(selectedIds()).toEqual([2]);
  });

  it("moeten aan tag- én categoriefilter voldoen", () => {
    selectedTags.value = ["bike", "safe"];
    showOnlyCategory(2);
    expect(selectedIds()).toEqual([]);
  });

  it("zijn leeg als er geen onderwerpen zijn", () => {
    issues.value = [];
    expect(selectedIds()).toEqual([]);
  });
});
