import { describe, expect, it } from "vitest";
import { tryCoordinateProviders } from "../../app/utils/tryCoordinateProviders";

/**
 * Het nulpunt van het Rijksdriehoekstelsel ligt bij de Onze Lieve Vrouwetoren
 * in Amersfoort: x = 155000, y = 463000, ongeveer 52,155° N en 5,387° O.
 */
const AMERSFOORT_RD = "155000 463000";
const AMERSFOORT_WGS84 = { lat: 52.155, lon: 5.387 };

describe("tryCoordinateProviders: coördinaten in het zoekveld herkennen", () => {
  it("herkent breedte- en lengtegraad (WGS84) met decimale komma's", () => {
    const [result] = tryCoordinateProviders("52,25; 6,16")!;
    expect(result).toMatchObject({ lat: 52.25, lon: 6.16, type: "coordinate" });
  });

  it("rekent Rijksdriehoekcoördinaten om naar breedte- en lengtegraad", () => {
    const [result] = tryCoordinateProviders(AMERSFOORT_RD)!;
    expect(result!.lat).toBeCloseTo(AMERSFOORT_WGS84.lat, 2);
    expect(result!.lon).toBeCloseTo(AMERSFOORT_WGS84.lon, 2);
  });

  it("herkent gewone tekst niet als coördinaat", () => {
    expect(tryCoordinateProviders("Deventer")).toBeUndefined();
  });

  it("negeert een getallenpaar dat buiten Nederland valt", () => {
    expect(tryCoordinateProviders("10 20")).toBeUndefined();
  });
});
