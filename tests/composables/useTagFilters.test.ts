// @vitest-environment jsdom
//
// Het tagfilter in de URL.
// De module roept bij het laden al Vue- of Pinia-functies aan en wordt daarom
// pas na vueGlobals geïmporteerd.
// Opzet: helpers/stateComposables.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";
import {
  setupStateComposables,
  cleanups,
  stubRoute,
} from "../helpers/stateComposables";

setupStateComposables();

describe("tagfilter", () => {
  /** De tags die de server aan deze gebruiker laat zien. */
  const tagsApi = reactive({ isLoaded: true, list: [] as string[] });

  beforeEach(() => {
    tagsApi.isLoaded = true;
    tagsApi.list = ["bike", "new", "safe"];
    vi.stubGlobal("useTagsApi", () => tagsApi);
  });

  async function tagFilters(
    query: Query = { tag: "bike,bike+safe", cat: "1" },
  ) {
    const route = stubRoute(query);
    const { useTagFilters } =
      await import("../../app/composables/useTagFilters");
    const tags = useTagFilters();
    cleanups.push(() => tags.$dispose());
    return { route, tags };
  }

  it("leest de tags uit de URL, gescheiden door komma of plus, zonder dubbele", async () => {
    const { tags } = await tagFilters({ tag: "bike,bike+safe" });
    expect(tags.selectedTags).toEqual(["bike", "safe"]);
  });

  it("negeert een tag-parameter die geen tekst is", async () => {
    const { tags } = await tagFilters({ tag: ["invalid"] });
    expect(tags.selectedTags).toEqual([]);
  });

  it("negeert een onbekende tag, maar laat hem in de URL staan", async () => {
    const { route, tags } = await tagFilters({ tag: "bike+intern" });

    expect(tags.selectedTags).toEqual(["bike"]);
    expect(tags.hasUnavailableTags).toBe(true);
    expect(route.query.tag).toBe("bike+intern");
  });

  it("filtert alsnog op de tag als die na inloggen bekend is", async () => {
    const { tags } = await tagFilters({ tag: "intern" });

    tagsApi.list = ["bike", "intern"];

    expect(tags.selectedTags).toEqual(["intern"]);
    expect(tags.hasUnavailableTags).toBe(false);
  });

  it("negeert nog niets zolang de tags niet geladen zijn", async () => {
    tagsApi.isLoaded = false;
    tagsApi.list = [];
    const { tags } = await tagFilters({ tag: "bike" });

    expect(tags.selectedTags).toEqual(["bike"]);
    expect(tags.hasUnavailableTags).toBe(false);
  });

  it("volgt een gewijzigde tag-parameter in de URL", async () => {
    const { route, tags } = await tagFilters({ tag: "bike" });
    route.query.tag = "safe";
    await nextTick();
    expect(tags.selectedTags).toEqual(["safe"]);
  });

  it("een gekozen tag aanklikken haalt hem uit de selectie en de URL", async () => {
    const { route, tags } = await tagFilters({ tag: "bike+safe" });
    await tags.toggleTag("safe");
    expect(tags.hasTag("safe")).toBe(false);
    expect(route.query.tag).toBe("bike");
  });

  it("een nieuwe tag aanklikken zet hem alfabetisch in de URL", async () => {
    const { route, tags } = await tagFilters({ tag: "bike+safe" });
    await tags.toggleTag("new");
    expect(route.query.tag).toBe("bike+new+safe");
  });

  it("de laatste tag wegklikken haalt alleen het tagfilter uit de URL", async () => {
    const { route, tags } = await tagFilters({ tag: "bike", cat: "1" });
    await tags.toggleTag("bike");
    expect(route.query).toEqual({ cat: "1" });
  });
});
