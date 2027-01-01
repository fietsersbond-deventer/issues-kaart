// @vitest-environment jsdom
//
// De lijst met MDI-iconen en zoeken daarin.
// Mocks: $fetch, en window.getComputedStyle voor de vraag of een icoon een teken heeft.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { vueGlobals } from "../helpers/vue";
import {
  getAllMdiIcons,
  getIconsByTag,
  getTagOptions,
  searchIcons,
  type MdiIcon,
} from "../../app/utils/getAllMdiIcons";

beforeEach(() => {
  vueGlobals();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("MDI-iconen", () => {
  const bike: MdiIcon = {
    name: "mdi-bike",
    tags: ["transport", "outdoors"],
    aliases: ["cycle"],
  };
  const tree: MdiIcon = {
    name: "mdi-tree",
    tags: [],
    aliases: [],
  };
  const icons = [bike, tree];
  const names = (found: MdiIcon[]) => found.map((icon) => icon.name);

  describe("getAllMdiIcons", () => {
    it("haalt de lijst bij de eigen server", async () => {
      const fetch = vi.fn().mockResolvedValue([bike]);
      vi.stubGlobal("$fetch", fetch);

      expect(await getAllMdiIcons()).toEqual([bike]);
      expect(fetch).toHaveBeenCalledWith("/api/icons/mdi");
    });

    it("geeft een lege lijst als de lijst niet geladen kan worden", async () => {
      vi.stubGlobal("$fetch", vi.fn().mockRejectedValue(new Error("offline")));
      expect(await getAllMdiIcons()).toEqual([]);
    });
  });

  it("zoekt iconen op tag, ongeacht hoofdletters", () => {
    expect(names(getIconsByTag(icons, "TRANSPORT"))).toEqual(["mdi-bike"]);
  });

  // De zoekterm kan in de naam, een tag of een alias staan.
  it.each([
    { query: "tree", field: "naam", found: ["mdi-tree"] },
    { query: "outdoors", field: "tag", found: ["mdi-bike"] },
    { query: "cycle", field: "alias", found: ["mdi-bike"] },
  ])("zoekt op $field: '$query'", ({ query, found }) => {
    expect(names(searchIcons(icons, query))).toEqual(found);
  });

  it("maakt tagkeuzes met het aantal iconen, meest gebruikte eerst", () => {
    // De fiets telt twee keer mee, dus 'transport' en 'outdoors' elk twee keer.
    expect(getTagOptions([bike, tree, bike])).toEqual([
      { title: "transport (2)", value: "transport" },
      { title: "outdoors (2)", value: "outdoors" },
    ]);
  });
});
