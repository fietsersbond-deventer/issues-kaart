// Toegestane categoriekleuren.
import { describe, expect, it } from "vitest";
import {
  CATEGORY_COLORS,
  defaultCategoryColor,
  nearestCategoryColor,
  toCategoryColor,
} from "../../shared/utils/categoryColors";

describe("categoriekleuren", () => {
  // Alleen kleuren uit het palet zijn toegestaan; een volledig ondoorzichtig
  // alfakanaal (FF) mag, net als kleine letters.
  it.each([
    { input: "#ffd503", expected: "#FFD503" },
    { input: "#FFD503FF", expected: "#FFD503" },
    { input: "#FFD50380", expected: null },
    { input: "#123456", expected: null },
    { input: undefined, expected: null },
  ])("toCategoryColor($input) geeft $expected", ({ input, expected }) => {
    expect(toCategoryColor(input)).toBe(expected);
  });

  it("geeft opeenvolgende nieuwe categorieën verschillende paletkleuren", () => {
    const defaults = [0, 1, 2].map(defaultCategoryColor);
    expect(new Set(defaults).size).toBe(3);
    for (const color of defaults) {
      expect(CATEGORY_COLORS).toContain(color);
    }
  });

  it("laat een kleur die al in het palet staat ongewijzigd", () => {
    for (const color of CATEGORY_COLORS) {
      expect(nearestCategoryColor(color)).toBe(color);
    }
  });

  // Kleuren van Google My Maps gaan naar de paletkleur die er het meest op lijkt.
  it.each([
    { name: "rood", fileColor: "#ff0000", paletteColor: "#E31E1E" },
    { name: "lichtblauw", fileColor: "#0288d1", paletteColor: "#0077B6" },
    { name: "geel", fileColor: "#ffea00", paletteColor: "#FFD503" },
    { name: "grijs", fileColor: "#757575", paletteColor: "#6C757D" },
  ])(
    "kiest voor $name ($fileColor) de paletkleur $paletteColor",
    ({ fileColor, paletteColor }) => {
      expect(nearestCategoryColor(fileColor)).toBe(paletteColor);
    },
  );
});
