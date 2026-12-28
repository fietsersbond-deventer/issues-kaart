// @vitest-environment jsdom
//
// MapMarker, MapPolyline en MapPolygon: losse vormen op de kaart. Vuetify en vue3-openlayers zijn stubs; `OlStub` onthoudt zijn props.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { defineComponent, type Component } from "vue";
import { fromLonLat } from "ol/proj";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import Marker from "../../../app/components/map/MapMarker.vue";
import Polyline from "../../../app/components/map/MapPolyline.vue";
import Polygon from "../../../app/components/map/MapPolygon.vue";

// Een driehoek bij de evenaar, in lengte- en breedtegraad.
const ORIGIN = [0, 0];

const EAST = [10, 0];
const NORTH_EAST = [10, 10];

/** Hetzelfde punt in kaartcoördinaten (Web Mercator). */
const toMap = (lonLat: number[]) => fromLonLat(lonLat);

/** Stub voor vue3-openlayers-onderdelen: toont zijn inhoud en onthoudt props. */
const OlStub = defineComponent({
  name: "OlStub",
  props: ["type", "coordinates", "color", "width", "features", "style"],
  template: "<div><slot /></div>",
});

const stubs = {
  ...uiStubs,
  OlFeature: OlStub,
  OlGeomPoint: OlStub,
  OlGeomLineString: OlStub,
  OlGeomPolygon: OlStub,
  OlStyle: OlStub,
  OlStyleIcon: OlStub,
  OlStyleStroke: OlStub,
  OlStyleFill: OlStub,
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

/** Rond coördinaten af op 6 decimalen, om ruis van de projectie weg te laten. */
function roundCoordinates(value: unknown): unknown {
  return Array.isArray(value)
    ? value.map(roundCoordinates)
    : Math.round((value as number) * 1e6) / 1e6 || 0;
}

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Losse kaartvormen (MapMarker, MapPolyline, MapPolygon)", () => {
  // Elk component tekent één OlFeature met daarin een geometrie.
  const shapes = [
    {
      name: "MapMarker",
      component: Marker,
      coordinates: EAST,
      expected: toMap(EAST),
    },
    {
      name: "MapPolyline",
      component: Polyline,
      coordinates: [ORIGIN, EAST],
      expected: [toMap(ORIGIN), toMap(EAST)],
    },
    {
      name: "MapPolygon",
      component: Polygon,
      coordinates: [[ORIGIN, EAST, NORTH_EAST, ORIGIN]],
      expected: [[ORIGIN, EAST, NORTH_EAST, ORIGIN].map(toMap)],
    },
  ];

  function mountShape(component: Component, coordinates: unknown) {
    return mountComponent(component, {
      props: { coordinates, color: "#123456", selected: true },
    });
  }

  it.each(shapes)(
    "$name zet de coördinaten om naar kaartcoördinaten",
    ({ component, coordinates, expected }) => {
      const wrapper = mountShape(component, coordinates);
      const [, geometry] = wrapper.findAllComponents(OlStub);
      expect(roundCoordinates(geometry!.props("coordinates"))).toEqual(
        roundCoordinates(expected),
      );
    },
  );

  it.each(shapes)(
    "$name meldt een klik op de vorm",
    async ({ component, coordinates }) => {
      const wrapper = mountShape(component, coordinates);
      const [feature] = wrapper.findAllComponents(OlStub);
      feature!.vm.$emit("click");
      await flushPromises();
      expect(wrapper.emitted("click")).toHaveLength(1);
    },
  );
});
