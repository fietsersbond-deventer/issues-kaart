// @vitest-environment jsdom
//
// Het tagfilter in de URL.
// De module roept bij het laden al Vue- of Pinia-functies aan en wordt daarom
// pas na vueGlobals geïmporteerd.
// Opzet: helpers/stateComposables.
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";
import {
  setupStateComposables,
  cleanups,
  stubRoute,
} from "../helpers/stateComposables";

setupStateComposables();

describe("tagfilter", () => {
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
