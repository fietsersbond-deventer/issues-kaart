// @vitest-environment jsdom
//
// Tests voor de kleinere onderdelen rond de kaart: tekenen, de werkbalk, de
// legenda, filters, losse kaartvormen, de laagvoorvertoning, gebieden,
// kaartbediening en ReactiveFeature.
//
// De componenten zelf zijn echt. Vuetify- en vue3-openlayers-onderdelen zijn
// vervangen door stubs: `Slot` toont alleen zijn inhoud, `OlStub` toont zijn
// inhoud en onthoudt zijn props, zodat de tests die kunnen lezen en er events
// mee kunnen uitsturen. De Nuxt-composables zijn per onderwerp nep; zie het
// commentaar bij elk `describe`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { defineComponent, ref, type Component } from "vue";
import mitt from "mitt";
import { Feature } from "ol";
import type { Control } from "ol/control";
import { Point, LineString, Polygon as PolygonGeometry } from "ol/geom";
import type { Geometry } from "ol/geom";
import { fromLonLat } from "ol/proj";
import { vueGlobals } from "./helpers/vue";
import { Slot, uiStubs } from "./helpers/ui";
import AddFeature from "../app/components/map/AddFeature.vue";
import Toolbar from "../app/components/Toolbar.vue";
import Legend from "../app/components/map/Legend.vue";
import LegendDescription from "../app/components/map/LegendDescription.vue";
import Summary from "../app/components/map/MapFilterSummary.vue";
import IssueFilter from "../app/components/IssueFilter.vue";
import Reset from "../app/components/map/ResetExtentControl.vue";
import SidePanel from "../app/components/map/SidePanel.vue";
import LayerPreview from "../app/components/map/LayerPreview.client.vue";
import Marker from "../app/components/map/MapMarker.vue";
import Polyline from "../app/components/map/MapPolyline.vue";
import Polygon from "../app/components/map/MapPolygon.vue";
import AreaTooltip from "../app/components/map/AreaTooltip.vue";
import Areas from "../app/components/map/Areas.vue";
import ControlContainer from "../app/components/map/ControlContainer.vue";
import CustomControl from "../app/components/ol-custom-control.vue";
import { ReactiveFeature } from "../app/utils/ReactiveFeature";
import type { NewIssue } from "../shared/types/Issue";
import type { MapEvents } from "../app/composables/useMapEventBus";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

// Een driehoek bij de evenaar, in lengte- en breedtegraad.
const ORIGIN = [0, 0];
const EAST = [10, 0];
const NORTH_EAST = [10, 10];

/** Hetzelfde punt in kaartcoördinaten (Web Mercator). */
const toMap = (lonLat: number[]) => fromLonLat(lonLat);

// ---------------------------------------------------------------------------
// Stubs
// ---------------------------------------------------------------------------

/** Stub voor vue3-openlayers-onderdelen: toont zijn inhoud en onthoudt props. */
const OlStub = defineComponent({
  name: "OlStub",
  props: ["type", "coordinates", "color", "width", "features", "style"],
  template: "<div><slot /></div>",
});

const stubs = {
  ...uiStubs,
  VTable: Slot,
  VIcon: true,
  VTooltip: Slot,
  VFadeTransition: Slot,
  LegendIndicator: true,
  Tag: true,
  MapLegend: true,
  MapLayerSwitcher: true,
  MapAreaTooltip: true,
  VNavigationDrawer: Slot,
  OlInteractionDraw: OlStub,
  OlFeature: OlStub,
  OlGeomPoint: OlStub,
  OlGeomLineString: OlStub,
  OlGeomPolygon: OlStub,
  OlStyle: OlStub,
  OlStyleIcon: OlStub,
  OlStyleStroke: OlStub,
  OlStyleFill: OlStub,
  OlMap: OlStub,
  OlView: OlStub,
  OlTileLayer: OlStub,
  OlSourceXYZ: OlStub,
  OlSourceTileWMS: OlStub,
  OlVectorLayer: OlStub,
  OlSourceVector: OlStub,
  OlOverlay: OlStub,
};

// ---------------------------------------------------------------------------
// Toestand die de componenten via Nuxt-composables lezen
// ---------------------------------------------------------------------------

let bus: ReturnType<typeof mitt<MapEvents>>;
/** Het concept-onderwerp waarin AddFeature de getekende vorm zet. */
const draft = ref<NewIssue | null>(null);
const selectedId = ref<number | null>(null);
const editing = ref(true);
const menuOpen = ref(true);

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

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
  editing.value = true;
  menuOpen.value = true;
  vi.stubGlobal("useMapEventBus", () => ({ inject: () => bus }));
  vi.stubGlobal("storeToRefs", (store: unknown) => store);
  vi.stubGlobal("useSelectedIssue", () => ({ issue: draft, selectedId }));
  vi.stubGlobal("useIsEditing", () => ({ isEditing: editing }));
  vi.stubGlobal("confirm", vi.fn().mockReturnValue(true));
  vi.stubGlobal("useMapMenu", () => ({ open: menuOpen }));
  vi.stubGlobal("useMapLayerPreference", () => ({
    preferredLayer: ref("Licht"),
  }));
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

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

describe("Werkbalk (Toolbar)", () => {
  // De werkbalk stuurt events naar AddFeature; de test vangt ze op.
  let wrapper: VueWrapper;
  let events: string[];

  async function clickTool(label: string) {
    await wrapper.get(`button[aria-label="${label}"]`).trigger("click");
  }

  /** Een geselecteerd onderwerp dat al een vorm heeft. */
  function selectIssueWithShape() {
    selectedId.value = 1;
    draft.value!.geometry = { type: "Point", coordinates: [6, 52] };
  }

  beforeEach(() => {
    events = [];
    bus.on("*", (type) => events.push(type));
    wrapper = mountComponent(Toolbar);
  });

  // Elk gereedschap wist eerst een eventuele vorige tekening.
  it.each([
    { label: "Teken punt", event: "startPoint" },
    { label: "Teken lijn", event: "startLine" },
    { label: "Teken vlak", event: "startPolygon" },
  ])("start met '$label' het event $event", async ({ label, event }) => {
    await clickTool(label);
    expect(events).toEqual(["clearFeature", event]);
  });

  it("stopt met tekenen bij een tweede klik op hetzelfde gereedschap", async () => {
    await clickTool("Teken punt");
    events.length = 0;
    await clickTool("Teken punt");
    expect(events).toEqual(["clearFeature"]);
  });

  it("houdt de bestaande vorm als de gebruiker het vervangen afbreekt", async () => {
    selectIssueWithShape();
    vi.mocked(globalThis.confirm).mockReturnValueOnce(false);
    await clickTool("Teken punt");
    expect(draft.value!.geometry).toEqual({
      type: "Point",
      coordinates: [6, 52],
    });
  });

  it("wist de bestaande vorm als de gebruiker het vervangen bevestigt", async () => {
    selectIssueWithShape();
    await clickTool("Teken punt");
    expect(draft.value!.geometry).toBeNull();
  });
});

describe("Legenda (Legend)", () => {
  // Twee categorieën: Routes (met toelichting) en Parking. Over alle
  // onderwerpen komen de tags "bike" en "safe" voor. Na filteren is er één
  // onderwerp over: Routes met de tag "bike". De tag "safe" is aangezet.
  // Rijen: 0 = Routes, 1 = Parking, 2 = bike, 3 = safe.
  const toggleCategoryVisibility = vi.fn();
  const toggleTag = vi.fn();
  const selectedIssues = ref<{ legend_id: number; tags: string[] }[]>([]);
  let wrapper: VueWrapper;

  const rows = () => wrapper.findAll("tr");
  const routesRow = () => rows()[0]!;
  const bikeRow = () => rows()[2]!;
  const safeRow = () => rows()[3]!;

  /** De getallen in de laatste kolom van elke rij. */
  function counters() {
    return wrapper.findAll(".counter").map((cell) => cell.text());
  }

  beforeEach(() => {
    toggleCategoryVisibility.mockClear();
    toggleTag.mockClear();
    selectedIssues.value = [{ legend_id: 1, tags: ["bike"] }];
    vi.stubGlobal("useCategoryFilters", () => ({
      usedCategories: ref([
        { id: 1, name: "Routes", description: "Roads" },
        { id: 2, name: "Parking" },
      ]),
      toggleCategoryVisibility,
      isCategoryVisible: (id: number) => id === 1,
    }));
    vi.stubGlobal("useIssues", () => ({
      issues: ref([{ tags: ["bike", "safe"] }]),
    }));
    vi.stubGlobal("useSelectedIssues", () => ({ selectedIssues }));
    vi.stubGlobal("useTagFilters", () => ({
      hasTag: (tag: string) => tag === "safe",
      toggleTag,
    }));
    vi.stubGlobal("useTagsApi", () => ({
      getTag: (tag: string) => ({ tag, label: tag }),
    }));
    wrapper = mountComponent(Legend);
  });

  it("telt per categorie en per tag de onderwerpen die na filteren over zijn", () => {
    // Parking heeft geen onderwerpen en dus geen getal; een tag toont 0.
    expect(counters()).toEqual(["1", "", "1", "0"]);
  });

  it.each([
    { action: "een klik", trigger: { event: "click" } },
    { action: "Enter", trigger: { event: "keydown", key: "Enter" } },
    { action: "de spatiebalk", trigger: { event: "keydown", key: " " } },
  ])("zet een categorie aan of uit met $action", async ({ trigger }) => {
    await routesRow().trigger(trigger.event, { key: trigger.key });
    expect(toggleCategoryVisibility).toHaveBeenCalledWith(1);
  });

  it("zet een tag met resultaten aan of uit met een klik", async () => {
    await bikeRow().trigger("click");
    expect(toggleTag).toHaveBeenCalledWith("bike");
  });

  it("laat een aangezette tag zonder resultaten nog uitzetten (met Enter)", async () => {
    await safeRow().trigger("keydown", { key: "Enter" });
    expect(toggleTag).toHaveBeenCalledWith("safe");
  });

  it("negeert een klik op een tag zonder resultaten die niet aan staat", async () => {
    selectedIssues.value = [];
    await flushPromises();
    await bikeRow().trigger("click");
    expect(toggleTag).not.toHaveBeenCalled();
  });

  describe("met veel tags", () => {
    // Tien tags: t1 komt het vaakst voor, t10 het minst. De tag t10 staat aan.
    const tagNames = Array.from({ length: 10 }, (_, i) => `t${i + 1}`);
    const openFilter = vi.fn();
    // Het filterdialoog zelf: geeft alleen zijn activator een open-functie.
    const IssueFilter = defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          slots.activator?.({ open: openFilter }),
    });

    beforeEach(() => {
      const issues = tagNames.flatMap((tag, i) =>
        Array.from({ length: 10 - i }, () => ({ tags: [tag] })),
      );
      vi.stubGlobal("useIssues", () => ({ issues: ref(issues) }));
      vi.stubGlobal("useTagFilters", () => ({
        hasTag: (tag: string) => tag === "t10",
        toggleTag,
      }));
      wrapper = mountComponent(Legend, {
        global: { stubs: { ...stubs, IssueFilter } },
      });
    });

    const tagRows = () =>
      rows()
        .slice(2)
        .map((row) => row.attributes("data-tag"));

    it("toont alleen de 8 meest gebruikte tags, plus een aangezette tag", () => {
      expect(tagRows()).toEqual([
        "t1",
        "t2",
        "t3",
        "t4",
        "t5",
        "t6",
        "t7",
        "t8",
        "t10",
      ]);
    });

    it("opent voor de overige tags het filter met alle tags", async () => {
      const link = wrapper.get(".legend-more-tags");
      expect(link.text()).toContain("en 1 andere tag");
      await link.trigger("click");
      expect(openFilter).toHaveBeenCalled();
    });
  });
});

describe("Legenda: toelichting (LegendDescription)", () => {
  // Zelfde categorieën als hierboven; alleen Routes heeft een toelichting.
  // VMenu toont hier zowel de knop (activator) als de inhoud.
  const toggleCategoryVisibility = vi.fn();
  let wrapper: VueWrapper;

  const VMenu = defineComponent({
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
  });

  const infoButton = () => wrapper.get("button");

  beforeEach(() => {
    toggleCategoryVisibility.mockClear();
    vi.stubGlobal("useCategoryFilters", () => ({
      usedCategories: ref([
        { id: 1, name: "Routes", description: "<p>Roads</p>" },
        { id: 2, name: "Parking" },
      ]),
      toggleCategoryVisibility,
      isCategoryVisible: () => true,
    }));
    vi.stubGlobal("useIssues", () => ({ issues: ref([]) }));
    vi.stubGlobal("useSelectedIssues", () => ({ selectedIssues: ref([]) }));
    vi.stubGlobal("useTagFilters", () => ({ hasTag: () => false }));
    vi.stubGlobal("useTagsApi", () => ({ getTag: vi.fn() }));
    wrapper = mountComponent(Legend, {
      global: {
        stubs: {
          ...stubs,
          VMenu,
          VCard: Slot,
          MapLegendDescription: LegendDescription,
        },
      },
    });
  });

  it("toont alleen een infoknop bij categorieën met een toelichting", () => {
    expect(
      wrapper
        .findAll("button")
        .map((button) => button.attributes("aria-label")),
    ).toEqual(["Toelichting Routes"]);
  });

  it("toont de toelichting als HTML", () => {
    expect(wrapper.get(".tooltip-content").html()).toContain("<p>Roads</p>");
  });

  it.each([
    { action: "een klik", trigger: { event: "click" } },
    { action: "Enter", trigger: { event: "keydown", key: "Enter" } },
    { action: "de spatiebalk", trigger: { event: "keydown", key: " " } },
  ])(
    "zet de categorie niet aan of uit bij $action op de infoknop",
    async ({ trigger }) => {
      await infoButton().trigger(trigger.event, { key: trigger.key });
      expect(toggleCategoryVisibility).not.toHaveBeenCalled();
    },
  );
});

describe("Filteroverzicht op de kaart (MapFilterSummary)", () => {
  // Er is een tagfilter actief en er is na filteren één onderwerp over.
  const resetFilters = vi.fn();
  let wrapper: VueWrapper;

  beforeEach(() => {
    resetFilters.mockClear();
    vi.stubGlobal("useResetFilters", () => resetFilters);
    vi.stubGlobal("useCategoryFilters", () => ({
      isShowingAllCategories: ref(false),
    }));
    vi.stubGlobal("useTagFilters", () => ({ selectedTags: ref(["bike"]) }));
    vi.stubGlobal("useSelectedIssues", () => ({ selectedIssues: ref([{}]) }));
    wrapper = mountComponent(Summary);
  });

  it("toont hoeveel plekken er na filteren op de kaart staan", () => {
    expect(wrapper.text()).toContain("1 plek op de kaart");
  });

  it("wist alle filters met een klik", async () => {
    await wrapper.get("button").trigger("click");
    expect(resetFilters).toHaveBeenCalled();
  });
});

describe("Filterdialoog (IssueFilter)", () => {
  // De URL filtert op ?tag=bike. Over alle onderwerpen komen de tags "safe",
  // "bike" en "night" voor; na filteren is er één onderwerp over, met de tags
  // "safe" en "bike". De onderwerpen zijn nog niet allemaal geladen.
  const resetFilters = vi.fn();
  const load = vi.fn();
  let wrapper: VueWrapper;

  const TagStub = defineComponent({
    name: "IssueTag",
    props: ["tag", "disabled"],
    template: "<span />",
  });

  /** Elke tag in de dialoog, met of hij uitgeschakeld is. */
  function tagStates() {
    return wrapper.findAllComponents(TagStub).map((tag) => ({
      tag: tag.props("tag").tag,
      disabled: tag.props("disabled"),
    }));
  }

  const showAllButton = () =>
    wrapper.findAll("button").find((button) => button.text() === "Toon alles")!;

  beforeEach(() => {
    resetFilters.mockClear();
    load.mockClear();
    vi.stubGlobal("useResetFilters", () => resetFilters);
    vi.stubGlobal("useRoute", () => ({ query: { tag: "bike" } }));
    vi.stubGlobal("useIssues", () => ({
      isLoaded: false,
      load,
      issues: ref([{ tags: ["safe", "bike"] }, { tags: ["night"] }]),
    }));
    vi.stubGlobal("useCategoryFilters", () => ({
      usedCategories: ref([{ id: 1, name: "Routes" }]),
    }));
    vi.stubGlobal("useTagFilters", () => ({
      hasTag: (tag: string) => tag === "bike",
    }));
    vi.stubGlobal("useSelectedIssues", () => ({
      selectedIssues: ref([{ tags: ["safe", "bike"] }]),
    }));
    vi.stubGlobal("useTagsApi", () => ({
      getTag: (tag: string) => ({ tag, label: tag }),
    }));
    wrapper = mountComponent(IssueFilter, {
      global: {
        stubs: { ...stubs, VBadge: Slot, CategoryChip: true, Tag: TagStub },
        directives: { tooltip: () => {} },
      },
    });
  });

  it("laadt alle onderwerpen als die nog niet geladen zijn", () => {
    expect(load).toHaveBeenCalled();
  });

  it("toont een chip per gebruikte categorie", () => {
    expect(wrapper.findAll("category-chip-stub")).toHaveLength(1);
  });

  it("toont alle tags op alfabetische volgorde", () => {
    expect(tagStates().map(({ tag }) => tag)).toEqual([
      "bike",
      "night",
      "safe",
    ]);
  });

  it("schakelt alleen tags zonder resultaten uit", () => {
    expect(tagStates()).toEqual([
      { tag: "bike", disabled: false },
      { tag: "night", disabled: true },
      { tag: "safe", disabled: false },
    ]);
  });

  it("maakt 'Toon alles' bruikbaar als de URL een filter bevat", () => {
    expect(showAllButton().attributes("disabled")).toBeUndefined();
  });

  it("wist met 'Toon alles' alle filters", async () => {
    await showAllButton().trigger("click");
    expect(resetFilters).toHaveBeenCalled();
  });
});

describe("Knop voor het overzicht (ResetExtentControl)", () => {
  it("meldt een klik als reset", async () => {
    const wrapper = mountComponent(Reset);
    await wrapper.get("button").trigger("click");
    expect(wrapper.emitted("reset")).toHaveLength(1);
  });
});

describe("Zijpaneel (SidePanel)", () => {
  it("sluit het paneel met de sluitknop", async () => {
    const wrapper = mountComponent(SidePanel);
    await wrapper.get("button").trigger("click");
    expect(menuOpen.value).toBe(false);
  });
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
    { name: "Licht", provider: "cartodb-basemaps" },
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

describe("Gebieden (AreaTooltip en Areas)", () => {
  // Nepkaart: houdt de listeners per event bij en geeft bij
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

  describe("andere gebieden en masker (Areas)", () => {
    // De huidige instantie is Deventer, met een driehoek als gebied. Echte
    // gebieden komen uit assets/gebieden.geojson.
    let areas: VueWrapper;

    /** De features in de twee lagen: andere gebieden en het masker. */
    function layerFeatures() {
      const [otherAreas, mask] = areas
        .findAllComponents(OlStub)
        .filter((component) => component.props("features"));
      return {
        otherAreas: otherAreas!.props("features") as Feature[],
        mask: mask!.props("features") as Feature[],
      };
    }

    beforeEach(() => {
      vi.stubGlobal("useCurrentArea", () => ({
        hostname: "deventer.kaart.fietsersbond.nl",
        area: {
          type: "Feature",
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

    it("dekt alles buiten het huidige gebied af met één masker", () => {
      const { mask } = layerFeatures();
      expect(mask).toHaveLength(1);
      expect(mask[0]!.get("current")).toBe(true);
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

describe("Kaartbediening (ControlContainer en ol-custom-control)", () => {
  // Nepkaart: houdt de OpenLayers-controls bij die erop staan.
  const controls: Control[] = [];
  const map = {
    addControl: (control: Control) => controls.push(control),
    removeControl: (control: Control) =>
      controls.splice(controls.indexOf(control), 1),
  };

  beforeEach(() => {
    controls.length = 0;
  });

  function mountControl(component: Component) {
    return mountComponent(component, {
      props: { position: "top-left" },
      slots: { default: "Inhoud" },
      global: { provide: { map } },
    });
  }

  describe.each([
    { name: "ControlContainer", component: ControlContainer },
    { name: "ol-custom-control", component: CustomControl },
  ])("$name", ({ component }) => {
    it("zet zijn inhoud als OpenLayers-control op de kaart", () => {
      mountControl(component);
      expect(controls.map((control) => control.element.textContent)).toEqual([
        "Inhoud",
      ]);
    });

    it("haalt de control weg als het component verdwijnt", () => {
      mountControl(component).unmount();
      expect(controls).toEqual([]);
    });
  });
});

describe("Bewerkbare vorm (ReactiveFeature)", () => {
  const line = {
    type: "LineString" as const,
    coordinates: [
      [6, 52],
      [7, 53],
    ],
  };

  it("is leeg bij het aanmaken", () => {
    const feature = new ReactiveFeature();
    expect(feature.coordinates).toBeNull();
    expect(feature.bounds).toBeNull();
  });

  it("maakt van een losse geometrie een feature", () => {
    const feature = new ReactiveFeature();
    feature.setFeature(line);
    expect(feature.feature.value?.geometry).toEqual(line);
  });

  it("onthoudt of de vorm bewerkbaar is", () => {
    const feature = new ReactiveFeature();
    feature.setFeature(line, true);
    expect(feature.editable.value).toBe(true);
  });

  it("berekent de omsluitende rechthoek", () => {
    const feature = new ReactiveFeature();
    feature.setFeature(line);
    expect(feature.bounds).toEqual({ west: 6, east: 7, south: 52, north: 53 });
  });

  it("is na clearFeature weer leeg en niet bewerkbaar", () => {
    const feature = new ReactiveFeature();
    feature.setFeature(line, true);
    feature.clearFeature();
    expect(feature.feature.value).toBeNull();
    expect(feature.editable.value).toBe(false);
  });

  it("weigert een geometrietype dat niet ondersteund wordt", () => {
    const feature = new ReactiveFeature();
    expect(() =>
      feature.setFeature({
        type: "Feature",
        properties: {},
        geometry: { type: "MultiPoint", coordinates: [] },
      }),
    ).toThrow("not supported");
  });
});
