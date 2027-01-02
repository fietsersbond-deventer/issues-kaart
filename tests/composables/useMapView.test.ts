// @vitest-environment jsdom
//
// Middelpunt, zoom en rotation van de kaart bijhouden.
// De composable is echt. De OpenLayers-kaart is gemockt: een object met alleen de
// methodes die de composable aanroept.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref, shallowRef } from "vue";
import { View } from "ol";
import { fromLonLat } from "ol/proj";
import { vueGlobals, withSetup } from "../helpers/vue";
import { useMapView } from "../../app/composables/useMapView";

/** Ingesteld middelpunt en zoomniveau (runtime-config). */
const CONFIG_CENTER = [6, 52];

const CONFIG_ZOOM = 10;

const wrappers: Array<{ unmount(): void }> = [];

/** Roep een composable aan in de setup van een leeg component. */
function mountComposable<T>(setup: () => T) {
  const mounted = withSetup(setup);
  wrappers.push(mounted.wrapper);
  return mounted;
}

/** Een template-ref naar ol-map, zoals de composables die krijgen. */
function mapRefWith<T>(map: T) {
  return shallowRef({ map }) as never;
}

beforeEach(() => {
  vueGlobals();
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: {
      map: {
        centerLon: String(CONFIG_CENTER[0]),
        centerLat: String(CONFIG_CENTER[1]),
        initialZoom: String(CONFIG_ZOOM),
      },
    },
  }));
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("Kaartbeeld volgen (useMapView)", () => {
  let view: View;
  let mapView: ReturnType<typeof useMapView>;

  beforeEach(() => {
    view = new View({ center: [0, 0], zoom: CONFIG_ZOOM });
    mapView = mountComposable(() =>
      useMapView(mapRefWith({ getView: () => view })),
    ).value;
  });

  it("begint op het ingestelde middelpunt, omgerekend naar kaartcoördinaten", () => {
    const [x, y] = fromLonLat(CONFIG_CENTER);
    expect(mapView.center.value[0]).toBeCloseTo(x!);
    expect(mapView.center.value[1]).toBeCloseTo(y!);
  });

  it("begint op het ingestelde zoomniveau", () => {
    expect(mapView.zoom.value).toBe(CONFIG_ZOOM);
  });

  it("volgt het verschuiven van de kaart", async () => {
    view.setCenter([100, 200]);
    await nextTick();
    expect(mapView.center.value).toEqual([100, 200]);
  });

  it("volgt het zoomen van de kaart", async () => {
    view.setZoom(12);
    await nextTick();
    expect(mapView.zoom.value).toBe(12);
  });

  it("draait de kaart meteen terug als die gedraaid wordt", async () => {
    view.setRotation(1);
    await nextTick();
    expect(view.getRotation()).toBe(0);
  });

  it("begint met volgen zodra de kaart na het mounten beschikbaar komt", async () => {
    const lateMapRef = ref<{ map?: { getView: () => View } }>({});
    const lateMapView = mountComposable(() =>
      useMapView(lateMapRef as never),
    ).value;
    const lateView = new View({ center: [0, 0], zoom: CONFIG_ZOOM });

    lateMapRef.value.map = { getView: () => lateView };
    await nextTick(); // de watcher ziet de kaart
    await nextTick(); // en draait na het renderen (flush: "post")
    lateView.setCenter([100, 200]);
    await nextTick();

    expect(lateMapView.center.value).toEqual([100, 200]);
  });
});
