// @vitest-environment jsdom
//
// Tests voor de achtergrondlagen van de kaart (MapBaseLayers.vue) en de
// onthouden laagkeuze (useMapLayerPreference). De componenten, de
// vue3-openlayers-componenten, OpenLayers zelf, de standaardlagen en
// sessionStorage zijn echt.
//
// Nep is alleen de kaart: een object dat de toegevoegde lagen in `layers`
// bijhoudt en removeLayer als mock heeft. De Nuxt-auto-imports worden als
// globals gezet.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { computed, effectScope, nextTick } from "vue";
import type TileLayer from "ol/layer/Tile";
import TileWMS from "ol/source/TileWMS";
import WMTS from "ol/source/WMTS";
import XYZ from "ol/source/XYZ";
import type TileSource from "ol/source/Tile";
import { get as getProjection, transform } from "ol/proj";
import BaseLayers from "../../../app/components/map/MapBaseLayers.vue";
import MapLayerSources from "../../../app/components/map/MapLayerSources.vue";
import { useMapLayerPreference } from "../../../app/composables/useMapLayerPreference";
import { useMapLayers } from "../../../app/composables/useMapLayers";
import { useMapOverlays } from "../../../app/composables/useMapOverlays";
import defaultMapLayers from "../../../shared/mapLayers.json";
import type { MapLayer } from "../../../shared/types/MapLayer";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const PREFERENCE_KEY = "preferred-map-layer";

/** Rijksdriehoeksstelsel (RD), de projectie van de PDOK-kaarten. */
const RD = "EPSG:28992";
/** Het gebied waarvoor RD gedefinieerd is, in RD-meters. */
const RD_EXTENT = [-285401.92, 22598.08, 595401.92, 903401.92];

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let wrapper: VueWrapper;
let preferenceScope: ReturnType<typeof effectScope>;

/** De lagen die de component aan de kaart toevoegde, in volgorde. */
const layers: TileLayer[] = [];
const map = {
  addLayer: vi.fn((layer: TileLayer) => layers.push(layer)),
  removeLayer: vi.fn(),
};

async function mountLayers() {
  wrapper = mount(BaseLayers, {
    global: {
      provide: { map },
      components: { MapLayerSources },
    },
  });
  await settle();
}

/** Wacht tot Vue de watchers en de doorgegeven laag-props heeft verwerkt. */
async function settle() {
  await nextTick();
  await nextTick();
}

/** De bronnen van een laag, van onder naar boven. */
function sourcesOf(label: string) {
  return layers
    .filter((candidate) => candidate.get("title") === label)
    .map((candidate) => candidate.getSource()!);
}

/** Stel eigen kaartlagen in, zoals een afdeling dat kan. */
function configureLayers(mapLayers: MapLayer[], overlays: MapLayer[] = []) {
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { map: { layers: mapLayers, overlays } },
  }));
}

/** De URL waarmee een bron één tegel ophaalt. */
function tileUrl(source: TileSource) {
  const projection = source.getProjection() ?? getProjection("EPSG:3857")!;
  const getUrl = (source as XYZ).getTileUrlFunction();
  return new URL(getUrl([10, 500, 300], 1, projection)!);
}

/** De titels van de lagen die nu zichtbaar zijn. */
function visibleLayers() {
  return layers
    .filter((candidate) => candidate.getVisible())
    .map((candidate) => candidate.get("title"));
}

/** De bronvermelding van een bron als tekst. */
function attributionOf(source: TileSource) {
  const getAttributions = source.getAttributions()!;
  return String(getAttributions({} as Parameters<typeof getAttributions>[0]));
}

/** De gedeelde laagvoorkeur, zoals de LayerSwitcher die gebruikt. */
function sharedPreference() {
  return preferenceScope.run(() => useMapLayerPreference())!;
}

beforeEach(() => {
  preferenceScope = effectScope();
  layers.length = 0;
  vi.clearAllMocks();
  sessionStorage.clear();
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useMapLayers", useMapLayers);
  vi.stubGlobal("useMapOverlays", useMapOverlays);
  configureLayers(defaultMapLayers.layers as MapLayer[]);
  vi.stubGlobal("useMapLayerPreference", useMapLayerPreference);
});

afterEach(() => {
  wrapper?.unmount();
  preferenceScope.stop();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("BaseLayers", () => {
  describe("lagen op de kaart", () => {
    it("stapelt de lagen in de volgorde van de config, met twee bronnen voor Foto", async () => {
      await mountLayers();
      expect(layers.map((candidate) => candidate.get("title"))).toEqual([
        "Licht",
        "Fiets",
        "Foto",
        "Foto",
      ]);
    });

    it("toont standaard alleen Licht", async () => {
      await mountLayers();
      expect(visibleLayers()).toEqual(["Licht"]);
    });

    it("verwijdert alle lagen van de kaart bij unmount", async () => {
      await mountLayers();
      wrapper.unmount();
      expect(map.removeLayer.mock.calls.map(([removed]) => removed)).toEqual(
        layers,
      );
    });
  });

  describe("bronnen", () => {
    it("haalt Licht als grijze XYZ-tegels van PDOK", async () => {
      await mountLayers();
      const [light] = sourcesOf("Licht") as XYZ[];
      expect(light).toBeInstanceOf(XYZ);
      expect(light!.getUrls()![0]).toContain(
        "service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs",
      );
    });

    it("haalt Fiets als XYZ-tegels van CyclOSM", async () => {
      await mountLayers();
      const [cycle] = sourcesOf("Fiets") as XYZ[];
      expect(cycle).toBeInstanceOf(XYZ);
      expect(cycle!.getUrls()).toEqual([
        "https://a.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png",
      ]);
    });

    // Een luchtfoto met de straatnamen eroverheen, beide van PDOK in RD.
    it.each([
      { index: 0, wmtsLayer: "Actueel_ortho25", format: "image/jpeg" },
      { index: 1, wmtsLayer: "labels", format: "image/png" },
    ])(
      "haalt bron $index van Foto als WMTS-laag $wmtsLayer in RD",
      async ({ index, wmtsLayer, format }) => {
        await mountLayers();
        const source = sourcesOf("Foto")[index] as WMTS;
        expect(source).toBeInstanceOf(WMTS);
        expect(source.getProjection()!.getCode()).toBe(RD);
        expect(source.getProjection()!.getExtent()).toEqual(RD_EXTENT);
        const query = Object.fromEntries(tileUrl(source).searchParams);
        expect(query).toMatchObject({
          layer: wmtsLayer,
          style: "default",
          tilematrixset: RD,
          TileMatrix: "10",
          Format: format,
        });
      },
    );

    it("vraagt van een WMS alle lagen in één verzoek", async () => {
      configureLayers([
        {
          label: "Netwerk",
          sources: [
            {
              type: "TileWMS",
              options: {
                url: "https://example.test/wms",
                params: { LAYERS: "paden,knooppunten", FORMAT: "image/jpeg" },
              },
            },
          ],
        },
      ]);
      await mountLayers();
      const [source] = sourcesOf("Netwerk");
      expect(source).toBeInstanceOf(TileWMS);
      expect(Object.fromEntries(tileUrl(source!).searchParams)).toMatchObject({
        LAYERS: "paden,knooppunten",
        STYLES: "",
        FORMAT: "image/jpeg",
        CRS: "EPSG:3857",
      });
    });

    it("volgt de zoomniveaus en TileMatrix-namen van een WMTS", async () => {
      configureLayers([
        {
          label: "Eigen",
          sources: [
            {
              type: "WMTS",
              options: {
                url: "https://example.test/wmts",
                layer: "kaart",
                matrixSet: RD,
                projection: RD,
                format: "image/png",
                tileZoomLevel: 14,
                tileMatrixPrefix: "EPSG:28992:",
              },
            },
          ],
        },
      ]);
      await mountLayers();
      const source = sourcesOf("Eigen")[0] as WMTS;
      expect(tileUrl(source).searchParams.get("TileMatrix")).toBe(
        "EPSG:28992:10",
      );
      // Veertien niveaus: 0 tot en met 13.
      expect(source.getTileGrid()!.getMaxZoom()).toBe(13);
    });

    it("registreert de RD-projectie zodat OpenLayers ernaar kan omrekenen", async () => {
      await mountLayers();
      // Het nulpunt van RD (Amersfoort) in WGS84-graden. Door de
      // datumverschuiving naar Bessel valt het iets naast de RD-oorsprong
      // (155000, 463000); de verwachte waarde komt uit proj4.
      const amersfoort = transform(
        [5.38763888888889, 52.15616055555555],
        "EPSG:4326",
        RD,
      );
      expect(amersfoort[0]).toBeCloseTo(155029.794084, 5);
      expect(amersfoort[1]).toBeCloseTo(463109.954315, 5);
    });

    it.each([
      { title: "Licht", attribution: "Kadaster" },
      { title: "Fiets", attribution: "OpenStreetMap" },
      { title: "Foto", attribution: "Kadaster" },
    ])("vermeldt $attribution bij $title", async ({ title, attribution }) => {
      await mountLayers();
      expect(attributionOf(sourcesOf(title)[0]!)).toContain(attribution);
    });
  });

  describe("laagvoorkeur", () => {
    // Foto heeft twee bronnen, die samen zichtbaar zijn.
    it.each([
      { stored: "Licht", visible: ["Licht"] },
      { stored: "Fiets", visible: ["Fiets"] },
      { stored: "Foto", visible: ["Foto", "Foto"] },
    ])("toont de opgeslagen laag $stored", async ({ stored, visible }) => {
      sessionStorage.setItem(PREFERENCE_KEY, stored);
      await mountLayers();
      expect(visibleLayers()).toEqual(visible);
    });

    it("volgt een keuze van buiten de component", async () => {
      await mountLayers();
      sharedPreference().preferredLayer.value = "Foto";
      await settle();
      expect(visibleLayers()).toEqual(["Foto", "Foto"]);
    });

    it("bewaart de keuze in sessionStorage", async () => {
      await mountLayers();
      sharedPreference().preferredLayer.value = "Foto";
      await settle();
      expect(sessionStorage.getItem(PREFERENCE_KEY)).toBe("Foto");
    });

    it("toont de eerste laag als de onthouden laag niet meer bestaat", async () => {
      sessionStorage.setItem(PREFERENCE_KEY, "Vervallen");
      await mountLayers();
      expect(sharedPreference().preferredLayer.value).toBe("Licht");
      expect(visibleLayers()).toEqual(["Licht"]);
    });
  });

  describe("lagen over de achtergrond", () => {
    /** De overlays die aan staan, gedeeld met de LayerSwitcher. */
    function sharedOverlays() {
      return preferenceScope.run(() => useMapOverlays())!.activeOverlays;
    }

    beforeEach(() => {
      const { layers: backgrounds, overlays } = defaultMapLayers;
      configureLayers(backgrounds as MapLayer[], overlays as MapLayer[]);
    });

    it("staan boven alle achtergronden en eerst uit", async () => {
      await mountLayers();
      expect(layers.map((candidate) => candidate.get("title"))).toEqual([
        "Licht",
        "Fiets",
        "Foto",
        "Foto",
        "Fietspaden",
        "Knooppunten",
        "Fietsongeval",
      ]);
      expect(visibleLayers()).toEqual(["Licht"]);
    });

    it("blijven aan bij een andere achtergrond", async () => {
      await mountLayers();
      sharedOverlays().value = ["Fietspaden"];
      await settle();
      expect(visibleLayers()).toEqual(["Licht", "Fietspaden"]);
      sharedPreference().preferredLayer.value = "Fiets";
      await settle();
      expect(visibleLayers()).toEqual(["Fiets", "Fietspaden"]);
    });

    it("worden onthouden, ook als een ervan niet meer bestaat", async () => {
      sessionStorage.setItem("map-overlays", '["Vervallen","Knooppunten"]');
      await mountLayers();
      expect(visibleLayers()).toEqual(["Licht", "Knooppunten"]);
    });
  });
});
