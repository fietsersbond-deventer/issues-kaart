// @vitest-environment jsdom
//
// Het categoriefilter in de URL.
// De module roept bij het laden al Vue- of Pinia-functies aan en wordt daarom
// pas na vueGlobals geïmporteerd.
// Opzet: helpers/stateComposables.
import { describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import {
  setupStateComposables,
  cleanups,
  stubRoute,
} from "../helpers/stateComposables";

setupStateComposables();

describe("categoriefilter", () => {
  // Categorie 3 bestaat, maar geen onderwerp gebruikt hem. Eén onderwerp heeft
  // geen categorie.
  const categories = ref([{ id: 1 }, { id: 2 }, { id: 3 }]);
  const issues = ref([
    { category_id: 1 },
    { category_id: 2 },
    { category_id: null },
  ]);

  async function categoryFilters(query: Query = { tag: "bike" }) {
    const route = stubRoute(query);
    vi.stubGlobal("storeToRefs", (value: unknown) => value);
    vi.stubGlobal("useCategories", () => ({ categories }));
    vi.stubGlobal("useIssues", () => ({ issues }));
    const { useCategoryFilters } =
      await import("../../app/composables/useCategoryFilters");
    const filters = useCategoryFilters();
    cleanups.push(() => filters.$dispose());
    return { route, filters };
  }

  it("biedt alleen categorieën aan die onderwerpen gebruiken", async () => {
    const { filters } = await categoryFilters();
    expect(filters.usedCategories).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it("toont zonder filter in de URL alle categorieën", async () => {
    const { filters } = await categoryFilters();
    expect(filters.isShowingAllCategories).toBe(true);
  });

  it("de eerste klik op een categorie toont alleen die categorie", async () => {
    const { route, filters } = await categoryFilters({ tag: "bike" });
    await filters.toggleCategoryVisibility(1);
    expect(route.query).toEqual({ cat: "1", tag: "bike" });
    expect(filters.isCategoryVisible(1)).toBe(true);
    expect(filters.isCategoryVisible(2)).toBe(false);
  });

  it("de laatste zichtbare categorie wegklikken toont weer alles", async () => {
    const { filters } = await categoryFilters({ cat: "1" });
    await filters.toggleCategoryVisibility(1);
    expect(filters.isShowingAllCategories).toBe(true);
  });

  it("negeert onbekende en ongeldige ids in de URL", async () => {
    const { filters } = await categoryFilters({ cat: "1,999,not-a-number" });
    expect([...filters.visibleCategoryIds]).toEqual([1]);
  });

  it("haalt het filter uit de URL als alle gebruikte categorieën gekozen zijn", async () => {
    const { route, filters } = await categoryFilters({ cat: "1" });
    await filters.toggleCategoryVisibility(2);
    expect(route.query.cat).toBeUndefined();
  });

  it("showAllCategories maakt alle categorieën weer zichtbaar", async () => {
    const { route, filters } = await categoryFilters({ cat: "1" });
    await filters.showAllCategories();
    expect(route.query.cat).toBeUndefined();
    expect(filters.isCategoryVisible(2)).toBe(true);
  });
});
