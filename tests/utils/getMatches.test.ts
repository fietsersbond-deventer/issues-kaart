// Zoekfragmenten uit een tekst.
import { describe, expect, it } from "vitest";
import { getMatches } from "../../shared/utils/getMatches";

describe("getMatches", () => {
  it("knipt het fragment af bij het opgegeven aantal spaties rond de zoekterm, ongeacht hoofdletters", () => {
    // Bij 1 spatie stopt het fragment bij de eerste spatie aan elke kant.
    expect(getMatches("one two BIKE three four five six", "bike", 1)).toEqual([
      "... BIKE ...",
    ]);
  });

  it("geeft bij 0 spaties alleen de zoekterm, voor elke keer dat die voorkomt", () => {
    expect(getMatches("bike here far apart bike", "bike", 0)).toEqual([
      "...bike...",
      "...bike...",
    ]);
  });

  it("vindt niets bij een lege zoekterm", () => {
    expect(getMatches("text", "")).toEqual([]);
  });

  it("vindt niets als de zoekterm niet voorkomt", () => {
    expect(getMatches("text", "missing")).toEqual([]);
  });
});
