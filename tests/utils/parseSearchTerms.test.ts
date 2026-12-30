import { describe, expect, it } from "vitest";
import { parseSearchTerms } from "../../shared/utils/parseSearchTerms";

describe("parseSearchTerms: zoektekst opdelen in termen", () => {
  it("houdt woorden tussen dubbele aanhalingstekens bij elkaar als één term", () => {
    expect(parseSearchTerms('fiets "zonder fietspad" route')).toEqual([
      "fiets",
      "zonder fietspad",
      "route",
    ]);
  });

  it("splitst op spaties en negeert extra witruimte", () => {
    expect(parseSearchTerms("  fiets   route  ")).toEqual(["fiets", "route"]);
  });

  it("neemt bij een niet-gesloten aanhalingsteken de rest van de tekst als één term", () => {
    expect(parseSearchTerms('fiets "zonder fietspad')).toEqual([
      "fiets",
      "zonder fietspad",
    ]);
  });
});
