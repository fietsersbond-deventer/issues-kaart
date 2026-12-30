// Tests voor useFilter: zoektermen in titels en snippets markeren met <mark>.
// `computed` is in Nuxt een auto-import; hier wordt de echte Vue-versie als
// globale functie aangeboden.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import { useFilter } from "../../app/composables/useFilter";

beforeEach(() => vi.stubGlobal("computed", computed));
afterEach(() => vi.unstubAllGlobals());

function emphasize(text: string, filters: string[]) {
  return useFilter(ref(filters)).emphasizeFilter(text);
}

describe("zoekresultaten markeren", () => {
  // Met en zonder zoekterm wordt HTML in de tekst nooit uitgevoerd.
  it.each([{ filters: [] }, { filters: ["fiets"] }])(
    "behandelt HTML in titels en snippets als tekst met filters $filters",
    ({ filters }) => {
      const result = emphasize(
        '<img src=x onerror="alert(1)"> fiets & route',
        filters,
      );
      expect(result).toContain(
        "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
      );
      expect(result).toContain("&amp; route");
      expect(result).not.toContain("<img");
    },
  );

  it("markeert alle overeenkomsten zonder hoofdlettergevoeligheid", () => {
    expect(emphasize("Fiets en fiets", ["fiets"])).toBe(
      "<mark>Fiets</mark> en <mark>fiets</mark>",
    );
  });

  it("laat tekst ongewijzigd als er geen zoekterm is", () => {
    expect(emphasize("Route", [])).toBe("Route");
  });

  it("geeft lege tekst leeg terug", () => {
    expect(emphasize("", [])).toBe("");
  });
});
