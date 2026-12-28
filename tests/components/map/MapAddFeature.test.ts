// @vitest-environment jsdom
//
// MapAddFeature: een punt, lijn of vlak tekenen op de kaart. Vuetify en vue3-openlayers zijn stubs; `OlStub` onthoudt zijn props.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { defineComponent, ref, type Component } from "vue";
import mitt from "mitt";
import { Feature } from "ol";
import { Point, LineString, Polygon as PolygonGeometry } from "ol/geom";
import type { Geometry } from "ol/geom";
import { fromLonLat } from "ol/proj";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import AddFeature from "../../../app/components/map/MapAddFeature.vue";
import type { NewIssue } from "../../../shared/types/Issue";
import type { MapEvents } from "../../../app/composables/useMapEventBus";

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
  OlInteractionDraw: OlStub,
};

let bus: ReturnType<typeof mitt<MapEvents>>;

/** Het concept-onderwerp waarin AddFeature de getekende vorm zet. */
const draft = ref<NewIssue | null>(null);

const selectedId = ref<number | null>(null);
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
  bus = mitt<MapEvents>();
  draft.value = { title: "Nieuw", description: "", tags: [] };
  selectedId.value = null;
  vi.stubGlobal("useMapEventBus", () => ({ inject: () => bus }));
  vi.stubGlobal("storeToRefs", (store: unknown) => store);
  vi.stubGlobal("useSelectedIssue", () => ({ issue: draft, selectedId }));
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Tekenen (AddFeature)", () => {
  // De werkbalk start het tekenen via de event bus. AddFeature toont dan de
  // OpenLayers-interactie Draw en zet de getekende vorm in het concept.
  let wrapper: VueWrapper;

  const shapes = [
    {
      shape: "punt",
      event: "startPoint",
      geometry: new Point(toMap(EAST)),
      expected: { type: "Point", coordinates: EAST },
    },
    {
      shape: "lijn",
      event: "startLine",
      geometry: new LineString([toMap(ORIGIN), toMap(EAST)]),
      expected: { type: "LineString", coordinates: [ORIGIN, EAST] },
    },
    {
      shape: "vlak",
      event: "startPolygon",
      geometry: new PolygonGeometry([
        [toMap(ORIGIN), toMap(EAST), toMap(NORTH_EAST), toMap(ORIGIN)],
      ]),
      expected: {
        type: "Polygon",
        coordinates: [[ORIGIN, EAST, NORTH_EAST, ORIGIN]],
      },
    },
  ] as const;

  async function emit(event: keyof MapEvents) {
    bus.emit(event);
    await flushPromises();
  }

  /** De Draw-interactie, of undefined als er niet getekend wordt. */
  function drawInteraction() {
    const draw = wrapper.findComponent(OlStub);
    return draw.exists() ? draw : undefined;
  }

  /** Laat Draw melden dat de gebruiker deze vorm heeft getekend. */
  async function finishDrawing(geometry: Geometry) {
    drawInteraction()!.vm.$emit("drawend", { feature: new Feature(geometry) });
    await flushPromises();
  }

  beforeEach(() => {
    wrapper = mountComponent(AddFeature);
  });

  it("tekent niets zolang niemand het tekenen start", () => {
    expect(drawInteraction()).toBeUndefined();
  });

  it.each(shapes)(
    "start met $event het tekenen van een $shape",
    async ({ event, expected }) => {
      await emit(event);
      expect(drawInteraction()!.props("type")).toBe(expected.type);
    },
  );

  it.each(shapes)(
    "zet een getekende $shape in lengte- en breedtegraad in het concept",
    async ({ event, geometry, expected }) => {
      await emit(event);
      await finishDrawing(geometry);
      expect(draft.value!.geometry!.type).toBe(expected.type);
      expect(roundCoordinates(draft.value!.geometry!.coordinates)).toEqual(
        expected.coordinates,
      );
    },
  );

  it("stopt met tekenen zodra de vorm af is", async () => {
    await emit("startPoint");
    await finishDrawing(new Point(toMap(EAST)));
    expect(drawInteraction()).toBeUndefined();
  });

  it("stopt met tekenen bij clearFeature", async () => {
    await emit("startPoint");
    await emit("clearFeature");
    expect(drawInteraction()).toBeUndefined();
  });
});
