// Tests voor de locatiezoeker via LocationIQ (LocationIQSearchProvider).
//
// Gemockt zijn:
// - $fetch: geeft per test een vaste lijst LocationIQ-resultaten terug;
// - useRuntimeConfig: levert de API-sleutel API_KEY, of een lege sleutel;
// - console.warn: stil, zodat de testuitvoer schoon blijft.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocationIQSearchProvider } from "../../app/utils/LocationIQSearchProvider";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const API_KEY = "test-key";
const SEARCH_URL = "https://eu1.locationiq.com/v1/search";
const DEVENTER_BBOX = { west: 6, south: 52, east: 7, north: 53 };

/** Een straat met OSM-gegevens, bounding box en lijngeometrie. */
const street = {
  place_id: 123,
  osm_type: "way",
  osm_id: 456,
  name: "Grote Synagoge",
  display_name:
    "Grote Synagoge, Prinsenplaats, Bergkwartier, Binnenstad, Deventer, Overijssel, Nederland, 7411 BP, Nederland",
  lat: "52.2",
  lon: "6.1",
  // LocationIQ geeft de bounding box als [zuid, noord, west, oost], als tekst.
  boundingbox: ["52.1", "52.3", "6.0", "6.2"],
  class: "highway",
  type: "residential",
  geojson: {
    type: "LineString",
    coordinates: [
      [6.0, 52.1],
      [6.2, 52.3],
    ],
  },
};

/** Een resultaat met alleen de verplichte velden: geen OSM-id, geen bounding box. */
const park = {
  place_id: 789,
  display_name: "Park, Deventer, Nederland",
  lat: "52.3",
  lon: "6.2",
};

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

const fetch = vi.fn();

function useApiKey(apiKey: string) {
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { locationiq: { apiKey } },
  }));
}

beforeEach(() => {
  fetch.mockReset().mockResolvedValue([]);
  vi.stubGlobal("$fetch", fetch);
  useApiKey(API_KEY);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("LocationIQSearchProvider: zoekvraag", () => {
  it("vraagt GeoJSON-geometrie op, beperkt tot het gegeven gebied", async () => {
    await LocationIQSearchProvider.search("Voorbeeldstraat", {
      bbox: DEVENTER_BBOX,
    });

    expect(fetch).toHaveBeenCalledWith(SEARCH_URL, {
      query: expect.objectContaining({
        q: "Voorbeeldstraat",
        key: API_KEY,
        polygon_geojson: "1",
        viewbox: "6,52,7,53",
        bounded: "1",
      }),
    });
  });

  it("zoekt niet bij minder dan twee tekens", async () => {
    expect(await LocationIQSearchProvider.search("a")).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("zoekt niet zonder API-sleutel", async () => {
    useApiKey("");
    expect(await LocationIQSearchProvider.search("straat")).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("LocationIQSearchProvider: resultaten", () => {
  it("zet een straat om naar een zoekresultaat met geometrie en bounding box", async () => {
    fetch.mockResolvedValueOnce([street]);

    const [result] = await LocationIQSearchProvider.search("Voorbeeldstraat");

    expect(result).toMatchObject({
      id: "way_456",
      // Het label bestaat uit de eerste drie delen van display_name.
      label: "Grote Synagoge, Prinsenplaats, Bergkwartier",
      lat: 52.2,
      lon: 6.1,
      boundingbox: { south: 52.1, west: 6, north: 52.3, east: 6.2 },
      geometry: street.geojson,
      // class "highway" wordt het type "straat".
      type: "straat",
    });
  });

  it("gebruikt place_id als id wanneer OSM-gegevens ontbreken", async () => {
    fetch.mockResolvedValueOnce([park]);

    const [result] = await LocationIQSearchProvider.search("Park");

    expect(result).toMatchObject({
      id: "789",
      label: "Park, Deventer, Nederland",
    });
  });

  it("laat resultaten met ongeldige coördinaten weg", async () => {
    fetch.mockResolvedValueOnce([
      { place_id: 1, display_name: "Ongeldige locatie", lat: "nope", lon: "6" },
    ]);

    expect(await LocationIQSearchProvider.search("straat")).toEqual([]);
  });

  it("geeft niets terug als LocationIQ met 404 meldt dat er niets gevonden is", async () => {
    fetch.mockRejectedValueOnce({ statusCode: 404 });

    expect(await LocationIQSearchProvider.search("niks")).toEqual([]);
  });

  it("geeft de fout door als LocationIQ het verzoek weigert", async () => {
    fetch.mockRejectedValueOnce({ statusCode: 403 });

    await expect(
      LocationIQSearchProvider.search("straat"),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("geeft niets terug als de zoekvraag is afgebroken", async () => {
    fetch.mockRejectedValueOnce(new Error("aborted"));

    expect(
      await LocationIQSearchProvider.search("straat", {
        signal: AbortSignal.abort(),
      }),
    ).toEqual([]);
  });
});
