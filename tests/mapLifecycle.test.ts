// @vitest-environment jsdom
//
// Tests voor de composables die de kaart volgen en bewegen:
// - useMapView: middelpunt, zoom en draaiing van de kaart bijhouden;
// - useMapResize: de afmetingen van de kaart bijhouden;
// - useMapLayerPreference: de gekozen achtergrondlaag onthouden;
// - useMapFocus: bepalen waar de kaart naartoe beweegt;
// - useCurrentArea: het gebied van deze instantie.
//
// De composables zijn echt. De OpenLayers-kaart is nep (een object met alleen
// de methodes die de composable aanroept), behalve waar een echte `View` of
// `TileLayer` makkelijker is. Hoe het doel van de kaart gekozen wordt, staat
// in mapFocusTarget.test.ts; hier gaat het om wanneer en hoe de kaart beweegt.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref, shallowRef } from "vue";
import { Feature, View } from "ol";
import { Point } from "ol/geom";
import TileLayer from "ol/layer/Tile";
import { fromLonLat } from "ol/proj";
import { vueGlobals, withSetup } from "./helpers/vue";
import { useMapView, useMapViewState } from "../app/composables/useMapView";
import { useMapResize } from "../app/composables/useMapResize";
import { useMapLayerPreference } from "../app/composables/useMapLayerPreference";
import { useMapFocus } from "../app/composables/useMapFocus";
import { useCurrentArea } from "../app/composables/useCurrentArea";
import { transformBboxToOpenLayers } from "../app/utils/getIssuesBbox";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

/** Ingesteld middelpunt en zoomniveau (runtime-config). */
const CONFIG_CENTER = [6, 52];
const CONFIG_ZOOM = 10;

/** Het gebied van deze instantie: [west, zuid, oost, noord]. */
const AREA_BBOX = [5, 51, 7, 53];

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

const wrappers: Array<{ unmount(): void }> = [];
let scope: ReturnType<typeof effectScope>;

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
  scope = effectScope();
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
  scope.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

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

  it("deelt de zoom met componenten buiten de kaart (useMapViewState)", async () => {
    view.setZoom(12);
    await nextTick();
    expect(useMapViewState().zoom.value).toBe(12);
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

describe("Kaartafmetingen volgen (useMapResize)", () => {
  // Nep-ResizeObserver: onthoudt het element en de callback, zodat de test
  // zelf een nieuwe afmeting kan melden.
  class FakeResizeObserver {
    static current: FakeResizeObserver;
    observed: Element | null = null;
    disconnected = false;
    constructor(public callback: ResizeObserverCallback) {
      FakeResizeObserver.current = this;
    }
    observe(element: Element) {
      this.observed = element;
    }
    disconnect() {
      this.disconnected = true;
    }
  }

  /** Meld dat de kaart nu `width` × `height` pixels is. */
  function resize(width: number, height: number) {
    FakeResizeObserver.current.callback(
      [{ contentRect: { width, height } }] as ResizeObserverEntry[],
      {} as ResizeObserver,
    );
  }

  const element = document.createElement("div");
  const map = { updateSize: vi.fn() };
  let mounted: ReturnType<
    typeof mountComposable<ReturnType<typeof useMapResize>>
  >;

  beforeEach(async () => {
    map.updateSize.mockClear();
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    mounted = mountComposable(() =>
      useMapResize(shallowRef({ $el: element, map }) as never),
    );
    await nextTick(); // de observer start na het mounten
  });

  it("observeert het element van de kaart", () => {
    expect(FakeResizeObserver.current.observed).toBe(element);
  });

  it("geeft de nieuwe breedte en hoogte door", () => {
    resize(800, 600);
    expect(mounted.value.mapWidth.value).toBe(800);
    expect(mounted.value.mapHeight.value).toBe(600);
  });

  it("laat OpenLayers de kaart opnieuw opmeten", () => {
    resize(800, 600);
    expect(map.updateSize).toHaveBeenCalled();
  });

  it("stopt met observeren als het component verdwijnt", () => {
    mounted.wrapper.unmount();
    expect(FakeResizeObserver.current.disconnected).toBe(true);
  });
});

describe("Voorkeur voor achtergrondlaag (useMapLayerPreference)", () => {
  let preference: ReturnType<typeof useMapLayerPreference>;
  let photoLayer: TileLayer;
  /** De template-ref naar het laagcomponent van de luchtfoto. */
  const layerRef = shallowRef<{
    tileLayer?: TileLayer;
    layer?: TileLayer;
  } | null>(null);

  beforeEach(() => {
    preference = scope.run(useMapLayerPreference)!;
    photoLayer = new TileLayer({ visible: false });
    layerRef.value = null;
    scope.run(() => preference.watchLayerVisibility(layerRef, "Foto"));
  });

  it("begint met de laag Licht", () => {
    expect(preference.preferredLayer.value).toBe("Licht");
  });

  it("kiest een laag zodra die zichtbaar wordt", async () => {
    layerRef.value = { tileLayer: photoLayer };
    await nextTick();
    photoLayer.setVisible(true);
    expect(preference.preferredLayer.value).toBe("Foto");
  });

  it("houdt de keuze als de laag weer onzichtbaar wordt", async () => {
    layerRef.value = { tileLayer: photoLayer };
    await nextTick();
    photoLayer.setVisible(true);
    photoLayer.setVisible(false);
    expect(preference.preferredLayer.value).toBe("Foto");
  });

  it("bewaart de keuze in sessionStorage", async () => {
    layerRef.value = { tileLayer: photoLayer };
    await nextTick();
    photoLayer.setVisible(true);
    await nextTick();
    expect(sessionStorage.getItem("preferred-map-layer")).toBe("Foto");
  });

  it("werkt ook met een component dat de laag als `layer` aanbiedt", async () => {
    layerRef.value = { layer: photoLayer };
    await nextTick();
    photoLayer.setVisible(true);
    expect(preference.preferredLayer.value).toBe("Foto");
  });

  it("verandert niets als het laagcomponent verdwijnt", async () => {
    layerRef.value = { tileLayer: photoLayer };
    await nextTick();
    layerRef.value = null;
    await nextTick();
    expect(preference.preferredLayer.value).toBe("Licht");
  });
});

describe("Kaart verplaatsen (useMapFocus)", () => {
  // Nep-view: `fit` onthoudt waar de kaart naartoe moest; de huidige zoom is
  // altijd 12. De debounce-tijden van useMapFocus (80 en 150 ms) lopen op
  // een nepklok; MOVE_DELAY_MS is ruim genoeg voor allebei.
  const CURRENT_ZOOM = 12;
  const MOVE_DELAY_MS = 200;
  const pointCoordinates = [6, 52];

  const view = {
    fit: vi.fn(),
    getZoom: () => CURRENT_ZOOM,
    cancelAnimations: vi.fn(),
    setCenter: vi.fn(),
    setZoom: vi.fn(),
  };
  const map = { getView: () => view, updateSize: vi.fn() };

  // Toestand die useMapFocus via Nuxt-stores leest.
  const selectedId = ref<number | null>(1);
  const issue = ref({
    id: 1,
    geometry: { type: "Point", coordinates: pointCoordinates },
  });
  const loaded = ref(false);
  const editing = ref(false);
  const selectedTags = ref<string[]>([]);
  const padding = ref<[number, number, number, number]>([0, 0, 0, 0]);
  const mapSize = ref<[number, number]>([800, 600]);
  let areaBbox: number[] | undefined;
  let focus: ReturnType<typeof useMapFocus>;

  function startMapFocus() {
    focus = scope.run(() => useMapFocus(mapRefWith(map), padding, mapSize))!;
  }

  /** Waar en hoe de kaart de laatste keer naartoe bewoog. */
  function lastMove() {
    const [extent, options] = view.fit.mock.lastCall!;
    return { extent, ...options };
  }

  /** De rechthoek op de kaart rond een [west, zuid, oost, noord] in graden. */
  function mapExtent(bbox: number[]) {
    return transformBboxToOpenLayers(bbox as [number, number, number, number]);
  }

  /** De rechthoek op de kaart rond één punt (west = oost, zuid = noord). */
  function pointExtent([lon, lat]: number[]) {
    return mapExtent([lon!, lat!, lon!, lat!]);
  }

  async function waitForMove() {
    await nextTick();
    await vi.advanceTimersByTimeAsync(MOVE_DELAY_MS);
  }

  async function finishLoading() {
    loaded.value = true;
    await waitForMove();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    selectedId.value = 1;
    issue.value = {
      id: 1,
      geometry: { type: "Point", coordinates: pointCoordinates },
    };
    loaded.value = false;
    editing.value = false;
    selectedTags.value = [];
    padding.value = [0, 0, 0, 0];
    mapSize.value = [800, 600];
    areaBbox = AREA_BBOX;

    vi.stubGlobal("storeToRefs", (store: unknown) => store);
    vi.stubGlobal("useSelectedIssue", () => ({ selectedId, issue }));
    vi.stubGlobal("useIssues", () => ({ isLoaded: loaded }));
    vi.stubGlobal("useSelectedIssues", () => ({
      selectedIssues: ref([issue.value]),
    }));
    vi.stubGlobal("useTagFilters", () => ({ selectedTags }));
    vi.stubGlobal("useCategoryFilters", () => ({
      visibleCategoryIds: ref(new Set([1])),
      isShowingAllCategories: ref(true),
    }));
    vi.stubGlobal("useIsEditing", () => ({ isEditing: editing }));
    vi.stubGlobal("useCurrentArea", () => ({ bbox: areaBbox }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("bij het starten", () => {
    it("toont het hele gebied van deze instantie", () => {
      startMapFocus();
      expect(lastMove().extent).toEqual(mapExtent(AREA_BBOX));
    });

    it("toont zonder gebied het ingestelde middelpunt en zoomniveau", () => {
      areaBbox = undefined;
      startMapFocus();
      expect(view.setCenter).toHaveBeenCalledWith(fromLonLat(CONFIG_CENTER));
      expect(view.setZoom).toHaveBeenCalledWith(CONFIG_ZOOM);
    });

    it("laat OpenLayers de kaart één keer opmeten, niet bij elke nieuwe afmeting", async () => {
      startMapFocus();
      mapSize.value = [600, 400];
      await nextTick();
      expect(map.updateSize).toHaveBeenCalledTimes(1);
    });

    it("houdt in het startbeeld rekening met een nieuwe marge", async () => {
      startMapFocus();
      padding.value = [100, 50, 50, 250];
      await nextTick();
      expect(lastMove()).toMatchObject({
        extent: mapExtent(AREA_BBOX),
        padding: [100, 50, 50, 250],
      });
    });
  });

  describe("naar het geselecteerde onderwerp", () => {
    beforeEach(startMapFocus);

    it("gaat na het laden naar het punt, en zoomt niet verder in dan 15", async () => {
      await finishLoading();
      // maxZoom = max(huidige zoom 12, 15)
      expect(lastMove()).toMatchObject({
        extent: pointExtent(pointCoordinates),
        maxZoom: 15,
      });
    });

    it("beweegt niet als het onderwerp tijdens bewerken verschuift", async () => {
      await finishLoading();
      view.fit.mockClear();
      editing.value = true;
      issue.value = {
        id: 1,
        geometry: { type: "Point", coordinates: [7, 53] },
      };
      await waitForMove();
      expect(view.fit).not.toHaveBeenCalled();
    });

    it("kiest het onderwerp als onderwerp en filter tegelijk veranderen", async () => {
      await finishLoading();
      selectedId.value = 2;
      issue.value = {
        id: 2,
        geometry: { type: "Point", coordinates: [7, 53] },
      };
      selectedTags.value = ["bike"];
      await waitForMove();
      expect(lastMove().extent).toEqual(pointExtent([7, 53]));
    });

    it("volgt een nieuwe marge, bijvoorbeeld bij het verslepen van een paneel", async () => {
      await finishLoading();
      padding.value = [10, 0, 0, 0];
      await waitForMove();
      expect(lastMove()).toMatchObject({
        extent: pointExtent(pointCoordinates),
        padding: [10, 0, 0, 0],
      });
    });

    it("past het beeld direct aan als de kaart van grootte verandert", async () => {
      await finishLoading();
      view.fit.mockClear();
      mapSize.value = [600, 400];
      await nextTick();
      expect(lastMove().extent).toEqual(pointExtent(pointCoordinates));
    });
  });

  describe("naar het overzicht", () => {
    beforeEach(startMapFocus);

    it("toont na een filterwijziging de gefilterde onderwerpen, tot hoogstens zoom 17", async () => {
      await finishLoading();
      selectedTags.value = ["bike"];
      await waitForMove();
      // Het enige gefilterde onderwerp is het punt zelf.
      expect(lastMove()).toMatchObject({
        extent: pointExtent(pointCoordinates),
        maxZoom: 17,
      });
    });

    it("toont met refit({ overview: true }) het gefilterde overzicht", async () => {
      await finishLoading();
      selectedTags.value = ["bike"];
      await nextTick();
      focus.refit({ overview: true });
      await waitForMove();
      expect(lastMove().maxZoom).toBe(17);
    });

    it("toont met refit({ overview: true }) zonder filter het hele gebied", async () => {
      await finishLoading();
      focus.refit({ overview: true });
      await waitForMove();
      expect(lastMove()).toMatchObject({
        extent: mapExtent(AREA_BBOX),
        maxZoom: undefined,
      });
    });

    it("doet niets met refit() zolang er nog niets getoond is", async () => {
      view.fit.mockClear();
      focus.refit();
      await waitForMove();
      expect(view.fit).not.toHaveBeenCalled();
    });
  });

  describe("naar een cluster", () => {
    const cluster = [
      new Feature(new Point([0, 0])),
      new Feature(new Point([100, 200])),
    ];

    beforeEach(startMapFocus);

    it("zoomt in op de punten in het cluster", () => {
      focus.focusCluster(cluster);
      expect(lastMove().extent).toEqual([0, 0, 100, 200]);
    });

    it("gebruikt de huidige marge en kaartgrootte, in 1 seconde, tot hoogstens zoom 18", () => {
      padding.value = [100, 50, 50, 250];
      focus.focusCluster(cluster);
      expect(lastMove()).toMatchObject({
        padding: [100, 50, 50, 250],
        size: [800, 600],
        maxZoom: 18,
        duration: 1000,
      });
    });

    it("zoomt niet in op een cluster tijdens bewerken", () => {
      view.fit.mockClear();
      editing.value = true;
      focus.focusCluster(cluster);
      expect(view.fit).not.toHaveBeenCalled();
    });
  });
});

describe("Gebied van deze instantie (useCurrentArea)", () => {
  // In jsdom is de hostnaam localhost. Het centrum van Deventer ligt rond
  // 6,16° oost en 52,25° noord.
  const DEVENTER = { lon: 6.16, lat: 52.25 };

  it("behandelt localhost als de instantie Deventer", () => {
    expect(useCurrentArea().hostname).toBe("deventer.kaart.fietsersbond.nl");
  });

  it("geeft het gebied als (multi)polygoon", () => {
    expect(useCurrentArea().area?.geometry.type).toMatch(/Polygon/);
  });

  it("geeft een omsluitende rechthoek om Deventer", () => {
    const [west, south, east, north] = useCurrentArea().bbox!;
    expect(west).toBeLessThan(DEVENTER.lon);
    expect(east).toBeGreaterThan(DEVENTER.lon);
    expect(south).toBeLessThan(DEVENTER.lat);
    expect(north).toBeGreaterThan(DEVENTER.lat);
  });
});
