// @vitest-environment jsdom
//
// Alle filters wissen.
// Opzet: helpers/stateComposables.
import { describe, expect, it, vi } from "vitest";
import { useResetFilters } from "../../app/composables/useResetFilters";
import { setupStateComposables } from "../helpers/stateComposables";

setupStateComposables();

describe("filters wissen", () => {
  it("haalt categorie- en tagfilter in één navigatiestap weg en laat de zoekterm staan", async () => {
    const push = vi.fn();
    vi.stubGlobal("useRoute", () => ({
      query: { cat: "1,2", tag: "bike", s: "crossing" },
    }));
    vi.stubGlobal("useRouter", () => ({ push }));

    await useResetFilters()();

    expect(push).toHaveBeenCalledExactlyOnceWith({ query: { s: "crossing" } });
  });
});
