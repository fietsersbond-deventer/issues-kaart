// @vitest-environment jsdom
//
// MapLegend: de legenda met filters. Vuetify is vervangen door stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { ref, type Component } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import Legend from "../../../app/components/map/MapLegend.vue";

const stubs = {
  ...uiStubs,
  CategoryIndicator: true,
  Tag: true,
  MapLegend: true,
};

const wrappers: Array<{ unmount(): void }> = [];

/** Mount een component en ruim het na de test op. */
function mountComponent(
  component: Component,
  options: Parameters<typeof mount>[1] = {},
) {
  const wrapper = mount(component, {
    ...options,
    global: { stubs, ...options.global },
  }) as VueWrapper;
  wrappers.push(wrapper);
  return wrapper;
}

beforeEach(() => {
  vueGlobals();
  vi.stubGlobal("storeToRefs", (store: unknown) => store);
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Legenda (Legend)", () => {
  // Twee categorieën: Routes (met toelichting) en Parking. Over alle
  // onderwerpen komen de tags "bike" en "safe" voor. Na filteren is er één
  // onderwerp over: Routes met de tag "bike". De tag "safe" is aangezet.
  // Rijen: 0 = Routes, 1 = Parking, 2 = bike, 3 = safe.
  const toggleCategoryVisibility = vi.fn();
  const toggleTag = vi.fn();
  const selectedIssues = ref<{ category_id: number; tags: string[] }[]>([]);
  let wrapper: VueWrapper;

  const rows = () => wrapper.findAll("tr");
  const routesRow = () => rows()[0]!;
  const bikeRow = () => rows()[2]!;
  const safeRow = () => rows()[3]!;

  /** De getallen in de laatste kolom van elke rij. */
  function counters() {
    return wrapper.findAll(".counter").map((cell) => cell.text());
  }

  beforeEach(() => {
    toggleCategoryVisibility.mockClear();
    toggleTag.mockClear();
    selectedIssues.value = [{ category_id: 1, tags: ["bike"] }];
    vi.stubGlobal("useCategoryFilters", () => ({
      usedCategories: ref([
        { id: 1, name: "Routes", description: "Roads" },
        { id: 2, name: "Parking" },
      ]),
      toggleCategoryVisibility,
      isCategoryVisible: (id: number) => id === 1,
    }));
    vi.stubGlobal("useIssues", () => ({
      issues: ref([{ tags: ["bike", "safe"] }]),
    }));
    vi.stubGlobal("useSelectedIssues", () => ({ selectedIssues }));
    vi.stubGlobal("useTagFilters", () => ({
      hasTag: (tag: string) => tag === "safe",
      toggleTag,
    }));
    vi.stubGlobal("useTagsApi", () => ({
      getTag: (tag: string) => ({ tag, label: tag }),
    }));
    wrapper = mountComponent(Legend);
  });

  it("telt per categorie en per tag de onderwerpen die na filteren over zijn", () => {
    // Parking heeft geen onderwerpen en dus geen getal; een tag toont 0.
    expect(counters()).toEqual(["1", "", "1", "0"]);
  });

  it.each([
    { action: "een klik", trigger: { event: "click" } },
    { action: "Enter", trigger: { event: "keydown", key: "Enter" } },
    { action: "de spatiebalk", trigger: { event: "keydown", key: " " } },
  ])("zet een categorie aan of uit met $action", async ({ trigger }) => {
    await routesRow().trigger(trigger.event, { key: trigger.key });
    expect(toggleCategoryVisibility).toHaveBeenCalledWith(1);
  });

  it("zet een tag met resultaten aan of uit met een klik", async () => {
    await bikeRow().trigger("click");
    expect(toggleTag).toHaveBeenCalledWith("bike");
  });

  it("laat een aangezette tag zonder resultaten nog uitzetten (met Enter)", async () => {
    await safeRow().trigger("keydown", { key: "Enter" });
    expect(toggleTag).toHaveBeenCalledWith("safe");
  });

  it("zet elke rij in een tbody, zodat de HTML van de server gelijk is aan die van de browser", () => {
    // Zonder tbody voegt de browser er zelf een toe en faalt de hydration.
    expect(rows().length).toBe(4);
    for (const row of rows()) {
      expect(row.element.parentElement?.tagName).toBe("TBODY");
    }
  });

  it("negeert een klik op een tag zonder resultaten die niet aan staat", async () => {
    selectedIssues.value = [];
    await flushPromises();
    await bikeRow().trigger("click");
    expect(toggleTag).not.toHaveBeenCalled();
  });
});
