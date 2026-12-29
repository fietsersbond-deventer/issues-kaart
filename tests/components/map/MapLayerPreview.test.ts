// @vitest-environment jsdom
//
// MapLayerPreview: voorvertoning van een achtergrondlaag. Vuetify en vue3-openlayers zijn stubs; `OlStub` onthoudt zijn props.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, type Component } from "vue";
import { fromLonLat } from "ol/proj";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import LayerPreview from "../../../app/components/map/MapLayerPreview.client.vue";
import MapLayerSources from "../../../app/components/map/MapLayerSources.vue";
import defaultMapLayers from "../../../shared/mapLayers.json";

/** Stub voor vue3-openlayers-onderdelen: toont zijn inhoud en onthoudt props. */
const OlStub = defineComponent({
  name: "OlStub",
  props: ["type", "coordinates", "color", "width", "features", "style"],
  template: "<div><slot /></div>",
});

const stubs = {
  ...uiStubs,
  OlMap: OlStub,
  OlView: OlStub,
  OlTileLayer: OlStub,
  OlSourceXYZ: OlStub,
  OlSourceTileWMS: OlStub,
  OlSourceWMTS: OlStub,
};

const wrappers: Array<{ unmount(): void }> = [];

/** Mount een component en ruim het na de test op. */
function mountComponent(
  component: Component,
  options: Parameters<typeof mount>[1] = {},
) {
  const wrapper = mount(component, {
    ...options,
    global: { stubs, ...options.global },
  }) as VueWrapper;
  wrappers.push(wrapper);
  return wrapper;
}

beforeEach(() => {
  vueGlobals();
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { map: { centerLat: "52", centerLon: "6" } },
  }));
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Voorvertoning van een achtergrondlaag (LayerPreview)", () => {
  const PreviewView = defineComponent({
    props: ["center", "zoom"],
    template: "<div />",
  });
  const TileSource = defineComponent({
    props: ["url", "layer"],
    template: "<div />",
  });

  function mountPreview(label: string) {
    const layers = defaultMapLayers.layers.filter(
      (item) => item.label === label,
    );
    return mountComponent(LayerPreview, {
      props: { layers },
      global: {
        components: { MapLayerSources },
        stubs: {
          ...stubs,
          OlView: PreviewView,
          OlSourceXYZ: TileSource,
          OlSourceWMTS: TileSource,
        },
      },
    });
  }

  // De voorvertoning toont alle bronnen van de laag, van onder naar boven.
  it.each([
    {
      label: "Licht",
      urls: ["service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs"],
    },
    { label: "Fiets", urls: ["tile-cyclosm.openstreetmap.fr"] },
    { label: "Foto", urls: ["luchtfotorgb", "brt-achtergrondkaart"] },
  ])("toont van $label de bronnen $urls", ({ label, urls }) => {
    const shown = mountPreview(label)
      .findAllComponents(TileSource)
      .map((source) => source.props("url"));
    expect(shown).toEqual(urls.map((url) => expect.stringContaining(url)));
  });

  it("toont het midden van de afdeling op zoomniveau 12", () => {
    const view = mountPreview("Licht").getComponent(PreviewView);
    expect(view.props()).toEqual({ center: fromLonLat([6, 52]), zoom: 12 });
  });
});
