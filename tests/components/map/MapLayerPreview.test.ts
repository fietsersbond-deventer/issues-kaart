// @vitest-environment jsdom
//
// MapLayerPreview: voorvertoning van een achtergrondlaag. Vuetify en vue3-openlayers zijn stubs; `OlStub` onthoudt zijn props.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, type Component } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import LayerPreview from "../../../app/components/map/MapLayerPreview.client.vue";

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
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Voorvertoning van een achtergrondlaag (LayerPreview)", () => {
  const PreviewView = defineComponent({
    props: ["center", "zoom", "rotation"],
    template: "<div />",
  });
  const TileSource = defineComponent({
    props: ["url", "layers"],
    template: "<div />",
  });

  function mountPreview(name: string) {
    return mountComponent(LayerPreview, {
      props: { name, center: [100, 200], zoom: 10, rotation: 0.5 },
      global: {
        stubs: {
          ...stubs,
          OlView: PreviewView,
          OlSourceXYZ: TileSource,
          OlSourceTileWMS: TileSource,
        },
      },
    });
  }

  // Elke laag heeft één bron, bij de aanbieder van die laag.
  it.each([
    {
      name: "Licht",
      provider: "service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs",
    },
    { name: "Fiets", provider: "tile-cyclosm.openstreetmap.fr" },
    { name: "Foto", provider: "service.pdok.nl" },
  ])("haalt $name bij $provider", ({ name, provider }) => {
    const urls = mountPreview(name)
      .findAllComponents(TileSource)
      .map((source) => source.props("url"));
    expect(urls).toEqual([expect.stringContaining(provider)]);
  });

  it("toont van de luchtfoto de laag Actueel_ortho25", () => {
    const source = mountPreview("Foto").getComponent(TileSource);
    expect(source.props("layers")).toBe("Actueel_ortho25");
  });

  it("toont dezelfde plek en draaiing als de kaart, 3 zoomniveaus verder uit", () => {
    const view = mountPreview("Licht").getComponent(PreviewView);
    expect(view.props()).toEqual({
      center: [100, 200],
      zoom: 10 - 3,
      rotation: 0.5,
    });
  });
});
