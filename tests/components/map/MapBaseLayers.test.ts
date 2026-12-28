// @vitest-environment jsdom
//
// Tests voor de achtergrondlagen van de kaart (BaseLayers.vue) en de
// onthouden laagkeuze (useMapLayerPreference). De component, de
// vue3-openlayers-componenten, OpenLayers zelf en sessionStorage zijn echt.
//
// Nep is alleen de kaart: een object dat de toegevoegde lagen in `layers`
// bijhoudt en removeLayer als mock heeft. De Nuxt-auto-imports `watch`,
// `useTemplateRef` en `useMapLayerPreference` worden als globals gezet.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { effectScope, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { OlTileLayer } from "vue3-openlayers/layers";
import { OlSourceXYZ, OlSourceWMTS } from "vue3-openlayers/sources";
import TileLayer from "ol/layer/Tile";
import WMTS from "ol/source/WMTS";
import XYZ from "ol/source/XYZ";
import type TileSource from "ol/source/Tile";
import { transform } from "ol/proj";
import BaseLayers from "../../../app/components/map/MapBaseLayers.vue";
import { useMapLayerPreference } from "../../../app/composables/useMapLayerPreference";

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
      components: {
        "ol-tile-layer": OlTileLayer,
        "ol-source-xyz": OlSourceXYZ,
        "ol-source-wmts": OlSourceWMTS,
      },
    },
  });
  await settle();
}

/** Wacht tot Vue de watchers en de doorgegeven laag-props heeft verwerkt. */
async function settle() {
  await nextTick();
  await nextTick();
}

function layer(title: string) {
  const found = layers.find((candidate) => candidate.get("title") === title);
  if (!found) throw new Error(`Laag ${title} staat niet op de kaart`);
  return found;
}

const sourceOf = <T extends TileSource>(title: string) =>
  layer(title).getSource() as T;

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
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("useTemplateRef", useTemplateRef);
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
    it("voegt de lagen Licht, Fiets, Foto en Straatnamen toe", async () => {
      await mountLayers();
      expect(layers.map((candidate) => candidate.get("title"))).toEqual([
        "Licht",
        "Fiets",
        "Foto",
        "Straatnamen",
      ]);
    });

    it("markeert Licht, Fiets en Foto als achtergrond, Straatnamen niet", async () => {
      await mountLayers();
      const baseLayers = layers
        .filter((candidate) => candidate.get("baseLayer"))
        .map((candidate) => candidate.get("title"));
      expect(baseLayers).toEqual(["Licht", "Fiets", "Foto"]);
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
      const light = sourceOf<XYZ>("Licht");
      expect(light).toBeInstanceOf(XYZ);
      expect(light.getUrls()![0]).toContain(
        "service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs",
      );
    });

    it("haalt Fiets als XYZ-tegels van CyclOSM", async () => {
      await mountLayers();
      const cycle = sourceOf<XYZ>("Fiets");
      expect(cycle).toBeInstanceOf(XYZ);
      expect(cycle.getUrls()).toEqual([
        "https://a.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png",
      ]);
    });

    // Beide lagen komen van PDOK als PNG-tegels in RD.
    it.each([
      { title: "Foto", wmtsLayer: "Actueel_ortho25" },
      { title: "Straatnamen", wmtsLayer: "labels" },
    ])(
      "haalt $title als WMTS-laag $wmtsLayer in RD",
      async ({ title, wmtsLayer }) => {
        await mountLayers();
        const source = sourceOf<WMTS>(title);
        expect(source).toBeInstanceOf(WMTS);
        expect(source.getLayer()).toBe(wmtsLayer);
        expect(source.getProjection()!.getCode()).toBe(RD);
        expect(source.getProjection()!.getExtent()).toEqual(RD_EXTENT);
        expect(source.getFormat()).toBe("image/png");
      },
    );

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
      expect(attributionOf(sourceOf(title))).toContain(attribution);
    });
  });

  describe("laagvoorkeur", () => {
    // Bij Foto horen de straatnamen; bij de andere lagen niet.
    it.each([
      { stored: "Licht", visible: ["Licht"] },
      { stored: "Fiets", visible: ["Fiets"] },
      { stored: "Foto", visible: ["Foto", "Straatnamen"] },
    ])("toont de opgeslagen laag $stored", async ({ stored, visible }) => {
      sessionStorage.setItem(PREFERENCE_KEY, stored);
      await mountLayers();
      expect(visibleLayers()).toEqual(visible);
    });

    it("volgt een keuze van buiten de component", async () => {
      await mountLayers();
      sharedPreference().preferredLayer.value = "Foto";
      await settle();
      expect(visibleLayers()).toEqual(["Foto", "Straatnamen"]);
    });

    it("bewaart de keuze in sessionStorage", async () => {
      await mountLayers();
      sharedPreference().preferredLayer.value = "Foto";
      await settle();
      expect(sessionStorage.getItem(PREFERENCE_KEY)).toBe("Foto");
    });

    it("maakt een laag die op de kaart zichtbaar wordt de voorkeur en verbergt de vorige", async () => {
      sessionStorage.setItem(PREFERENCE_KEY, "Foto");
      await mountLayers();
      const { preferredLayer } = sharedPreference();
      layer("Fiets").setVisible(true);
      await settle();
      expect(preferredLayer.value).toBe("Fiets");
      expect(visibleLayers()).toEqual(["Fiets"]);
    });

    it("toont de straatnamen als Foto op de kaart zichtbaar wordt", async () => {
      await mountLayers();
      layer("Foto").setVisible(true);
      await settle();
      expect(sharedPreference().preferredLayer.value).toBe("Foto");
      expect(visibleLayers()).toEqual(["Foto", "Straatnamen"]);
    });
  });
});

describe("watchLayerVisibility", () => {
  /** Volgt een laagref voor de laag Fiets, zonder component. */
  function watchFietsRef() {
    const preference = sharedPreference();
    const layerRef = shallowRef<{ layer?: TileLayer } | null>(null);
    preferenceScope.run(() =>
      preference.watchLayerVisibility(layerRef, "Fiets"),
    );
    return { preferredLayer: preference.preferredLayer, layerRef };
  }

  it("negeert een laagref zonder laag", async () => {
    const { preferredLayer, layerRef } = watchFietsRef();
    layerRef.value = {};
    await settle();
    layerRef.value = null;
    await settle();
    expect(preferredLayer.value).toBe("Licht");
  });

  it("volgt ook een component die de laag als `layer` aanbiedt", async () => {
    const { preferredLayer, layerRef } = watchFietsRef();
    const fiets = new TileLayer({ visible: false });
    layerRef.value = { layer: fiets };
    await settle();
    fiets.setVisible(true);
    await settle();
    expect(preferredLayer.value).toBe("Fiets");
  });

  it("verandert de voorkeur niet als de laag verborgen wordt", async () => {
    const { preferredLayer, layerRef } = watchFietsRef();
    const fiets = new TileLayer({ visible: true });
    layerRef.value = { layer: fiets };
    await settle();
    preferredLayer.value = "Foto";
    fiets.setVisible(false);
    await settle();
    expect(preferredLayer.value).toBe("Foto");
  });
});
