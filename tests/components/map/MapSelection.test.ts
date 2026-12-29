// @vitest-environment jsdom
//
// Tests voor klikken en bewerken op de kaart (Map.client.vue). Echt zijn:
// de kaart zelf, IssueLayer, useMapIssueInteractions, useEditableMapFeatures
// en de OpenLayers-interactie Select, die een klik omzet in een selectie.
//
// Nep zijn:
// - de vue3-openlayers-componenten: lege stubs; de stub van ol-source-vector
//   biedt een echte VectorSource aan (`source`) waar de test features in zet;
// - MapAddFeature: laat via `drawing` weten of er getekend wordt;
// - useMapFocus: `focusCluster` onthoudt alleen waarop ingezoomd moest worden;
// - navigateTo: onthoudt waar de kaart naartoe navigeerde;
// - de route heeft altijd het filter `?tag=fiets`.
// Bij de start is onderwerp 1 geselecteerd.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shallowMount, type VueWrapper } from "@vue/test-utils";
import {
  computed,
  defineComponent,
  nextTick,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import Feature from "ol/Feature";
import type Collection from "ol/Collection";
import VectorSource from "ol/source/Vector";
import Select from "ol/interaction/Select";
import { click } from "ol/events/condition";
import { Point, LineString, Polygon } from "ol/geom";
import MapIssueFeature from "../../../app/components/map/MapIssueFeature.vue";
import IssueLayer from "../../../app/components/map/MapIssueLayer.vue";
import { useMapIssueInteractions } from "../../../app/composables/useMapIssueInteractions";
import MapComponent from "../../../app/components/map/Map.client.vue";
import { useEditableMapFeatures } from "../../../app/composables/useEditableMapFeatures";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const SELECTED_ID = 1;
const FILTER_QUERY = { tag: "fiets" };

function issueFeature(id: number, geometry = new Point([6, 52])) {
  return new Feature({ id, geometry });
}

/** Een cluster zoals OpenLayers dat maakt: de punten staan in `features`. */
function cluster(...members: Feature[]) {
  return new Feature({ features: members, geometry: new Point([6, 52]) });
}

// ---------------------------------------------------------------------------
// Toestand die de kaart via Nuxt-composables leest
// ---------------------------------------------------------------------------

let source: VectorSource;
const editing = ref(false);
const drawing = ref(false);
const selectedId = ref<number | null>(SELECTED_ID);
const issue = ref<unknown>(null);
const mapIssues = ref<unknown[]>([]);
const navigate = vi.fn();
const focusCluster = vi.fn();

// ---------------------------------------------------------------------------
// Stubs voor OpenLayers- en kaartonderdelen
// ---------------------------------------------------------------------------

const SelectStub = defineComponent({
  name: "OlInteractionSelect",
  emits: ["select"],
  template: "<div />",
});
const ModifyStub = defineComponent({
  name: "OlInteractionModify",
  props: ["features"],
  emits: ["modifyend"],
  template: "<div />",
});
const SourceStub = defineComponent({
  setup(_, { expose }) {
    expose({ source });
  },
  template: "<div><slot /></div>",
});
const AddFeatureStub = defineComponent({
  setup(_, { expose }) {
    expose({ isDrawing: drawing });
  },
  template: "<div />",
});
const Container = defineComponent({ template: "<div><slot /></div>" });
const VectorLayerStub = defineComponent({
  props: ["style"],
  template: "<div><slot /></div>",
});

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let wrapper: VueWrapper;
/** Een echte Select-interactie, gekoppeld aan de stub in de kaart. */
let select: Select;
/** Het feature van het geselecteerde onderwerp, zoals de kaart het tekent. */
let selectedFeature: Feature;

/** Mount de kaart met onderwerp 1 als geselecteerd onderwerp met deze vorm. */
function mountMap(geometry: Point | LineString | Polygon = new Point([6, 52])) {
  selectedFeature = issueFeature(SELECTED_ID, geometry);
  source.addFeature(selectedFeature);
  const selectedIssue = {
    id: SELECTED_ID,
    title: "Onderwerp",
    geometry: {
      type: geometry.getType(),
      coordinates: geometry.getCoordinates(),
    },
  };
  issue.value = selectedIssue;
  // De gefilterde lijst heeft een eigen kopie, net als in de echte store.
  mapIssues.value = [structuredClone(selectedIssue)];

  wrapper = shallowMount(MapComponent, {
    global: {
      renderStubDefaultSlot: true,
      stubs: {
        MapIssueLayer: IssueLayer,
        MapIssueFeature,
        "ol-map": Container,
        "ol-view": true,
        "ol-tile-layer": true,
        "ol-source-xyz": true,
        "ol-source-wmts": true,
        "ol-vector-layer": VectorLayerStub,
        "ol-feature": true,
        "ol-geom-point": true,
        "ol-geom-line-string": true,
        "ol-geom-polygon": true,
        "ol-attribution-control": true,
        "ol-interaction-select": SelectStub,
        "ol-interaction-modify": ModifyStub,
        "ol-source-vector": SourceStub,
        MapAddFeature: AddFeatureStub,
        MapBaseLayers: true,
        MapControlContainer: true,
        MapResetExtentControl: true,
        MapFilterSummary: true,
        SizeCalculator: true,
        MapLegend: true,
        MapLayerSwitcher: true,
        MapAreas: true,
        MapTooltips: true,
      },
    },
  });

  select = new Select({ condition: click, style: null });
  select.on("select", (event) =>
    wrapper.getComponent(SelectStub).vm.$emit("select", event),
  );
}

/** Klik op de kaart; zonder `hit` is dat een klik op lege kaartgrond. */
async function clickMap(hit?: Feature) {
  select.handleEvent({
    type: "click",
    pixel: [10, 10],
    originalEvent: {
      shiftKey: false,
      altKey: false,
      metaKey: false,
      ctrlKey: false,
    },
    map: {
      forEachFeatureAtPixel: (
        _pixel: unknown,
        callback: (feature: Feature, layer: unknown) => void,
      ) => {
        if (hit) callback(hit, {});
      },
    },
  } as Parameters<Select["handleEvent"]>[0]);
  await nextTick();
}

async function startEditing() {
  editing.value = true;
  await nextTick();
}

/** Of de kaart nu een vorm laat bewerken (Modify actief). */
function isModifyActive() {
  return wrapper.findComponent(ModifyStub).exists();
}

/** De features die Modify nu mag aanpassen. */
function editableFeatures() {
  const features: Collection<Feature> = wrapper
    .getComponent(ModifyStub)
    .props("features");
  return features.getArray();
}

/** Waar de kaart naartoe navigeerde, als die navigeerde. */
function navigations() {
  return navigate.mock.calls.map(([target]) => target);
}

beforeEach(() => {
  vi.clearAllMocks();
  source = new VectorSource();
  editing.value = false;
  drawing.value = false;
  selectedId.value = SELECTED_ID;
  issue.value = null;
  mapIssues.value = [];

  // Nuxt importeert deze functies automatisch; in tests geven we ze zelf mee.
  for (const [name, value] of Object.entries({
    ref,
    computed,
    watch,
    nextTick,
    shallowRef,
    useTemplateRef,
    useEditableMapFeatures,
    useMapIssueInteractions,
  }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("storeToRefs", (store: unknown) => store);
  vi.stubGlobal("useSelectedIssue", () => ({ issue, selectedId }));
  vi.stubGlobal("useSelectedIssues", () => ({ selectedIssues: mapIssues }));
  vi.stubGlobal("useRoute", () => ({ query: FILTER_QUERY }));
  vi.stubGlobal("useMapLayerPreference", () => ({
    preferredLayer: ref("Licht"),
    watchLayerVisibility: vi.fn(),
  }));
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { map: { clusteringEnabled: false } },
  }));
  vi.stubGlobal("useVDisplay", () => ({ mobile: ref(false) }));
  vi.stubGlobal("useIsEditing", () => ({ isEditing: editing }));
  vi.stubGlobal("useMapView", () => ({ zoom: ref(15), center: ref([0, 0]) }));
  vi.stubGlobal("useMapResize", () => ({
    mapWidth: ref(800),
    mapHeight: ref(600),
  }));
  vi.stubGlobal("useMapFocus", () => ({ refit: vi.fn(), focusCluster }));
  vi.stubGlobal("navigateTo", navigate);
});

afterEach(() => {
  wrapper?.unmount();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Kaartselectie: klikken op een onderwerp", () => {
  beforeEach(() => mountMap());

  it("gaat naar het aangeklikte onderwerp en houdt het filter in de URL", async () => {
    await clickMap(issueFeature(2));
    expect(navigations()).toEqual([{ path: "/kaart/2", query: FILTER_QUERY }]);
  });

  it("selecteert het aangeklikte onderwerp", async () => {
    await clickMap(issueFeature(2));
    expect(selectedId.value).toBe(2);
  });

  it("meldt de klik aan de ouder (feature-clicked)", async () => {
    await clickMap(issueFeature(2));
    expect(wrapper.emitted("feature-clicked")).toHaveLength(1);
  });

  // Alleen een positief geheel getal is een geldig onderwerp-ID.
  it.each([
    { description: "geen ID", id: undefined },
    { description: "null", id: null },
    { description: "tekst", id: "1" },
    { description: "NaN", id: NaN },
    { description: "0", id: 0 },
    { description: "negatief", id: -1 },
  ])(
    "negeert een feature met ongeldig onderwerp-ID ($description)",
    async ({ id }) => {
      await clickMap(new Feature({ id }));
      expect(navigations()).toEqual([]);
      expect(selectedId.value).toBe(SELECTED_ID);
    },
  );
});

describe("Kaartselectie: clusters", () => {
  beforeEach(() => mountMap());

  it("gaat bij een cluster van één punt direct naar dat onderwerp", async () => {
    await clickMap(cluster(issueFeature(2)));
    expect(navigations()).toEqual([{ path: "/kaart/2", query: FILTER_QUERY }]);
  });

  it("zoomt bij een cluster van meer punten in op die punten", async () => {
    const members = [issueFeature(2), issueFeature(3)];
    await clickMap(cluster(...members));
    expect(focusCluster).toHaveBeenCalledWith(members);
  });

  it("navigeert niet bij een cluster van meer punten", async () => {
    await clickMap(cluster(issueFeature(2), issueFeature(3)));
    expect(navigations()).toEqual([]);
  });

  it("haalt het tijdelijke cluster weer uit de selectie", async () => {
    await clickMap(cluster(issueFeature(2), issueFeature(3)));
    expect(select.getFeatures().getLength()).toBe(0);
  });
});

describe("Kaartselectie: vorm bewerken", () => {
  it.each([
    { shape: "punt", geometry: new Point([6, 52]) },
    {
      shape: "lijn",
      geometry: new LineString([
        [6, 52],
        [6.1, 52.1],
      ]),
    },
    {
      shape: "vlak",
      geometry: new Polygon([
        [
          [6, 52],
          [6.1, 52],
          [6.1, 52.1],
          [6, 52],
        ],
      ]),
    },
  ])(
    "maakt een $shape van het geselecteerde onderwerp direct bewerkbaar",
    async ({ geometry }) => {
      mountMap(geometry);
      await startEditing();
      expect(editableFeatures()).toEqual([selectedFeature]);
    },
  );

  it("houdt de vorm één keer bewerkbaar als je erop klikt", async () => {
    mountMap();
    await startEditing();
    await clickMap(selectedFeature);
    expect(editableFeatures()).toEqual([selectedFeature]);
  });

  it("navigeert niet bij een klik op het onderwerp dat al geselecteerd is", async () => {
    mountMap();
    await startEditing();
    await clickMap(selectedFeature);
    expect(navigations()).toEqual([]);
  });

  it("houdt de vorm bewerkbaar na een klik op lege kaartgrond", async () => {
    mountMap();
    await startEditing();
    await clickMap();
    expect(selectedId.value).toBe(SELECTED_ID);
    expect(editableFeatures()).toEqual([selectedFeature]);
  });

  it("stopt met bewerken zolang er getekend wordt", async () => {
    mountMap();
    await startEditing();
    drawing.value = true;
    await nextTick();
    expect(isModifyActive()).toBe(false);
  });

  it("biedt niets te bewerken zolang een nieuw geselecteerd onderwerp nog laadt", async () => {
    mountMap();
    await startEditing();
    selectedId.value = 2;
    await nextTick();
    expect(isModifyActive()).toBe(false);
  });

  it("maakt een nieuw geselecteerd onderwerp bewerkbaar zodra het geladen is", async () => {
    mountMap();
    await startEditing();
    selectedId.value = 2;
    await nextTick();

    const next = issueFeature(2, new Point([6.1, 52.1]));
    source.addFeature(next);
    issue.value = {
      id: 2,
      geometry: { type: "Point", coordinates: [6.1, 52.1] },
    };
    await nextTick();

    expect(editableFeatures()).toEqual([next]);
  });
});
