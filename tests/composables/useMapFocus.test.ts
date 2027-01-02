// @vitest-environment jsdom
//
// Bepalen waar de kaart naartoe beweegt.
// De composable is echt. De OpenLayers-kaart is gemockt: een object met alleen de
// methodes die de composable aanroept.
// Hoe het doel gekozen wordt, staat in mapFocusTarget.test.ts; hier gaat het om
// wanneer en hoe de kaart beweegt.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref, shallowRef } from "vue";
import { Feature } from "ol";
import { Point } from "ol/geom";
import { fromLonLat } from "ol/proj";
import { vueGlobals } from "../helpers/vue";
import { useMapFocus } from "../../app/composables/useMapFocus";
import { transformBboxToOpenLayers } from "../../app/utils/getIssuesBbox";

/** Ingesteld middelpunt en zoomniveau (runtime-config). */
const CONFIG_CENTER = [6, 52];

const CONFIG_ZOOM = 10;

/** Het gebied van deze instantie: [west, zuid, oost, noord]. */
const AREA_BBOX = [5, 51, 7, 53];

let scope: ReturnType<typeof effectScope>;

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
  scope.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Kaart verplaatsen (useMapFocus)", () => {
  // Mock-view: `fit` onthoudt waar de kaart naartoe moest; de huidige zoom is
  // altijd 12. De debounce-tijden van useMapFocus (80 en 150 ms) lopen op
  // fake timers; MOVE_DELAY_MS is ruim genoeg voor allebei.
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

  // State die useMapFocus via Nuxt-stores leest.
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

  /** De bounding box op de kaart rond een [west, zuid, oost, noord] in graden. */
  function mapExtent(bbox: number[]) {
    return transformBboxToOpenLayers(bbox as [number, number, number, number]);
  }

  /** De bounding box op de kaart rond één punt (west = oost, zuid = noord). */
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

    it("houdt in het startbeeld rekening met een nieuwe padding", async () => {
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

    it("volgt een nieuwe padding, bijvoorbeeld bij het verslepen van een paneel", async () => {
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

    it("toont na het uitzetten van het filter alle onderwerpen, niet het hele gebied", async () => {
      await finishLoading();
      selectedTags.value = ["bike"];
      await waitForMove();
      selectedTags.value = [];
      await waitForMove();
      expect(lastMove()).toMatchObject({
        extent: pointExtent(pointCoordinates),
        maxZoom: 13,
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

    it("toont met refit({ overview: true }) zonder filter alle onderwerpen, tot hoogstens zoom 13", async () => {
      await finishLoading();
      focus.refit({ overview: true });
      await waitForMove();
      expect(lastMove()).toMatchObject({
        extent: pointExtent(pointCoordinates),
        maxZoom: 13,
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

    it("gebruikt de huidige padding en kaartgrootte, in 1 seconde, tot hoogstens zoom 18", () => {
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
