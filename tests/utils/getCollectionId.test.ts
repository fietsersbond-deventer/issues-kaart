// De collectienaam waarop het icoon van een zoekresultaat gekozen wordt.
import { describe, expect, it } from "vitest";
import { getCollectionId } from "../../app/utils/getCollectionId";

const baseResult = { label: "x", lat: 1, lon: 1 };

describe("getCollectionId", () => {
  it("gebruikt het type van het resultaat", () => {
    expect(getCollectionId({ ...baseResult, type: "adres" })).toBe("adres");
  });

  it("valt terug op collection_id uit de ruwe PDOK-gegevens", () => {
    const item = {
      ...baseResult,
      raw: { properties: { collection_id: "plaats" } },
    };
    expect(getCollectionId(item)).toBe("plaats");
  });

  it("geeft niets terug als beide ontbreken", () => {
    expect(getCollectionId(baseResult)).toBeUndefined();
  });
});
