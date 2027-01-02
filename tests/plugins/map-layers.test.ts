// Kaartlagen lezen en controleren bij de start.
// Mocks: defineNitroPlugin en console.error.
import defaultMapLayers from "../../shared/mapLayers.json";
import { testOverlays } from "../helpers/mapOverlays";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Kaartlagen lezen bij de start", () => {
  beforeEach(() =>
    vi.stubGlobal("defineNitroPlugin", (plugin: unknown) => plugin),
  );

  const wmts = {
    url: "https://example.test/wmts",
    layer: "foto",
    matrixSet: "RD",
    projection: "EPSG:28992",
    format: "image/jpeg",
  };

  /** Een lijst met één laag met één bron. */
  function withSource(type: string, options: object) {
    return { layers: [{ label: "Laag", sources: [{ type, options }] }] };
  }

  async function errors(mapLayers: unknown) {
    const { mapLayersErrors } = await import("../../server/plugins/map-layers");
    return mapLayersErrors(mapLayers);
  }

  it("keurt de standaardlagen goed", async () => {
    expect(await errors(defaultMapLayers)).toEqual([]);
  });

  it.each([
    {
      type: "XYZ",
      options: { url: "https://example.test/{z}/{x}/{y}.png", maxZoom: 18 },
    },
    {
      type: "TileWMS",
      options: {
        url: "https://example.test/wms",
        params: { LAYERS: "a,b", TRANSPARENT: true },
      },
    },
    {
      type: "WMTS",
      options: { ...wmts, tileZoomLevel: 14, tileMatrixPrefix: "RD:" },
    },
  ])("keurt een bron van type $type goed", async ({ type, options }) => {
    expect(await errors(withSource(type, options))).toEqual([]);
  });

  // Elke fout noemt de plek in de lijst en wat er mis is.
  it.each([
    {
      fault: "een lijst zonder layers",
      config: {},
      error: "/ must have required property 'layers'",
    },
    {
      fault: "een lege lijst",
      config: { layers: [] },
      error: "/layers must NOT have fewer than 1 items",
    },
    {
      fault: "een onbekend type",
      config: withSource("WFS", {}),
      error: '/layers/0/sources/0 value of tag "type" must be in oneOf',
    },
    {
      fault: "een XYZ-URL zonder tilenummers",
      config: withSource("XYZ", { url: "https://example.test/" }),
      error: "/layers/0/sources/0/options/url must match pattern",
    },
    {
      fault: "een WMS zonder LAYERS",
      config: withSource("TileWMS", {
        url: "https://example.test/wms",
        params: {},
      }),
      error:
        "/layers/0/sources/0/options/params must have required property 'LAYERS'",
    },
    {
      fault: "een typefout in een optie",
      config: withSource("WMTS", { ...wmts, matrixset: "RD" }),
      error:
        "/layers/0/sources/0/options must NOT have additional properties: matrixset",
    },
    {
      fault: "een dubbel label",
      config: {
        layers: [...defaultMapLayers.layers, defaultMapLayers.layers[0]],
      },
      error: "label komt vaker voor: Licht",
    },
    {
      fault: "een dubbel label bij de overlays",
      config: {
        ...defaultMapLayers,
        overlays: [testOverlays[0], testOverlays[0]],
      },
      error: "label komt vaker voor: Bankjes",
    },
    {
      fault: "een overlay met de naam van een achtergrond",
      config: {
        ...defaultMapLayers,
        overlays: [{ ...testOverlays[0], label: "Licht" }],
      },
      error: "label komt vaker voor: Licht",
    },
  ])("meldt $fault", async ({ config: mapLayers, error }) => {
    expect(await errors(mapLayers)).toEqual([expect.stringContaining(error)]);
  });

  describe("bestand van de afdeling", () => {
    let directory: string;
    beforeEach(() => {
      directory = mkdtempSync(join(tmpdir(), "map-layers-"));
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      rmSync(directory, { recursive: true });
    });

    /** Start de plugin en geef de lagen die een bezoeker meekrijgt. */
    async function startWith(path: string) {
      vi.stubEnv("NUXT_MAP_LAYERS_PATH", path);
      const requestConfig = { public: { map: {} } };
      vi.stubGlobal("useRuntimeConfig", () => requestConfig);
      const plugin = (await import("../../server/plugins/map-layers"))
        .default as unknown as (nitroApp: unknown) => void;
      plugin({
        hooks: { hook: (_name: string, onRequest: () => void) => onRequest() },
      });
      return requestConfig.public.map;
    }

    function writeLayers(content: string) {
      const path = join(directory, "kaartlagen.json");
      writeFileSync(path, content);
      return path;
    }

    it("geeft zonder pad de standaardlagen mee", async () => {
      const { layers, overlays } = defaultMapLayers;
      expect(await startWith("")).toEqual({ layers, overlays });
    });

    it("vervangt de standaardlagen door die uit het bestand", async () => {
      const own = withSource("WMTS", wmts);
      const path = writeLayers(JSON.stringify(own));
      expect(await startWith(path)).toEqual({ ...own, overlays: [] });
    });

    // De server start niet; de melding noemt het bestand.
    it.each([
      {
        fault: "een ongeldige lijst",
        content: '{"layers":[]}',
        error: "is ongeldig",
      },
      { fault: "kapotte JSON", content: '{"layers":[', error: "niet lezen" },
    ])("stopt de server bij $fault", async ({ content, error }) => {
      const path = writeLayers(content);
      await expect(startWith(path)).rejects.toThrow(error);
      await expect(startWith(path)).rejects.toThrow(path);
    });

    it("stopt de server als het bestand ontbreekt", async () => {
      const path = join(directory, "ontbreekt.json");
      await expect(startWith(path)).rejects.toThrow(`Kan ${path} niet lezen`);
    });
  });
});
