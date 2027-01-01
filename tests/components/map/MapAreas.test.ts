// @vitest-environment jsdom
//
// MapAreas en MapAreaTooltip: andere gebieden op de kaart. Vuetify en vue3-openlayers zijn stubs; `OlStub` onthoudt zijn props.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { defineComponent, type Component } from "vue";
import { Feature } from "ol";
import type { Style } from "ol/style";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import AreaTooltip from "../../../app/components/map/MapAreaTooltip.vue";
import Areas from "../../../app/components/map/MapAreas.vue";

/** Stub voor vue3-openlayers-onderdelen: toont zijn inhoud en onthoudt props. */
const OlStub = defineComponent({
  name: "OlStub",
  props: ["type", "coordinates", "color", "width", "features", "style"],
  template: "<div><slot /></div>",
});

const stubs = {
  ...uiStubs,
  MapAreaTooltip: true,
  OlVectorLayer: OlStub,
  OlSourceVector: OlStub,
  OlOverlay: OlStub,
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

describe("Gebieden (AreaTooltip en Areas)", () => {
  // Mock-kaart: houdt de listeners per event bij en geeft bij
  // `getFeaturesAtPixel` de features in `hits` terug.
  type Listener = (event: unknown) => void;
  const listeners = new Map<string, Set<Listener>>();
  let hits: Feature[] = [];
  const viewport = document.createElement("div");
  const map = {
    on: (name: string, listener: Listener) => {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)!.add(listener);
    },
    un: (name: string, listener: Listener) =>
      listeners.get(name)?.delete(listener),
    getViewport: () => viewport,
    getFeaturesAtPixel: () => hits,
  };

  /** Een ander gebied, met een link naar zijn eigen kaart. */
  function areaFeature(name = "Ander gebied") {
    return new Feature({ name, areaUrl: "https://example.test" });
  }

  /** Laat de kaart een event uitsturen naar alle listeners. */
  function emit(name: string, features: Feature[]) {
    hits = features;
    listeners
      .get(name)
      ?.forEach((listener) => listener({ pixel: [0, 0], coordinate: [1, 2] }));
  }

  function listenerCount() {
    return [...listeners.values()].reduce((sum, set) => sum + set.size, 0);
  }

  beforeEach(() => {
    listeners.clear();
    hits = [];
    viewport.style.cursor = "";
  });

  describe("naam van het gebied onder de muis (AreaTooltip)", () => {
    let tooltip: VueWrapper;

    beforeEach(() => {
      tooltip = mountComponent(AreaTooltip, { global: { provide: { map } } });
    });

    it("toont de naam van het gebied onder de muis", async () => {
      emit("pointermove", [areaFeature()]);
      await flushPromises();
      expect(tooltip.text()).toBe("Ander gebied");
    });

    it("toont een handje als cursor boven een gebied", () => {
      emit("pointermove", [areaFeature()]);
      expect(viewport.style.cursor).toBe("pointer");
    });

    it("toont geen naam als er een onderwerp boven het gebied ligt", async () => {
      emit("pointermove", [areaFeature()]);
      emit("pointermove", [areaFeature(), new Feature()]);
      await flushPromises();
      expect(tooltip.text()).toBe("");
    });

    it("stopt met luisteren als het component verdwijnt", () => {
      tooltip.unmount();
      expect(listenerCount()).toBe(0);
    });

    it("zet de cursor terug als het component verdwijnt", () => {
      emit("pointermove", [areaFeature()]);
      tooltip.unmount();
      expect(viewport.style.cursor).toBe("");
    });
  });

  describe("andere gebieden en de eigen grens (Areas)", () => {
    // De huidige instantie is Deventer, met een driehoek als gebied. De andere
    // gebieden komen uit assets/gebieden.geojson.
    let areas: VueWrapper;

    /** De features per laag: de andere gebieden en de grens van het eigen gebied. */
    function layerFeatures() {
      const [otherAreas, border] = areas
        .findAllComponents(OlStub)
        .filter((component) => component.props("features"))
        .map((component) => component.props("features") as Feature[]);
      return { otherAreas: otherAreas!, border: border! };
    }

    beforeEach(() => {
      vi.stubGlobal("useCurrentArea", () => ({
        hostname: "deventer.kaart.fietsersbond.nl",
        area: {
          type: "Feature",
          properties: { areaUrl: "https://deventer.kaart.fietsersbond.nl" },
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [6, 52],
                [7, 52],
                [7, 53],
                [6, 52],
              ],
            ],
          },
        },
      }));
      areas = mountComponent(Areas, { global: { provide: { map } } });
    });

    it("tekent van het eigen gebied alleen de grens, zonder vulling", () => {
      expect(layerFeatures().border).toHaveLength(1);
      const [, borderStyle] = areas
        .findAllComponents(OlStub)
        .map((component) => component.props("style"))
        .filter(Boolean);
      for (const style of borderStyle() as Style[]) {
        expect(style.getStroke()).not.toBeNull();
        expect(style.getFill()).toBeNull();
      }
    });

    it("markeert een ander gebied ook waar de eigen grens eroverheen loopt", () => {
      const { otherAreas, border } = layerFeatures();
      emit("pointermove", [border[0]!, otherAreas[0]!]);
      expect(otherAreas[0]!.get("hover")).toBe(true);
    });

    it("toont de andere gebieden, maar niet het huidige", () => {
      const urls = layerFeatures().otherAreas.map(
        (area) => new URL(area.get("areaUrl")).hostname,
      );
      expect(urls.length).toBeGreaterThan(0);
      expect(urls).not.toContain("deventer.kaart.fietsersbond.nl");
    });

    it("markeert het gebied onder de muis", () => {
      const [area] = layerFeatures().otherAreas;
      emit("pointermove", [area!]);
      expect(area!.get("hover")).toBe(true);
    });

    it("gaat nergens heen bij een klik naast een gebied", () => {
      const before = location.href;
      emit("singleclick", []);
      expect(location.href).toBe(before);
    });

    it("stopt met luisteren als het component verdwijnt", () => {
      areas.unmount();
      expect(listenerCount()).toBe(0);
    });
  });
});
