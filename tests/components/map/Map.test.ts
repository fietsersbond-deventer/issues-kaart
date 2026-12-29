// @vitest-environment jsdom
//
// Tests voor de kaartcomponent (Map.client.vue). BaseLayers en IssueLayer zijn
// echt; de OpenLayers-componenten zijn vervangen door lege componenten
// (stubs). Die tekenen niets, maar de tests kunnen hun props lezen en hun
// events uitsturen.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import {
  shallowRef,
  computed,
  defineComponent,
  nextTick,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import { Collection, Feature } from "ol";
import { Point, LineString, Polygon } from "ol/geom";
import type { Geometry } from "ol/geom";
import { fromLonLat } from "ol/proj";
import type { Circle, Style } from "ol/style";
import MapIssueFeature from "../../../app/components/map/MapIssueFeature.vue";
import IssueLayer from "../../../app/components/map/MapIssueLayer.vue";
import { useEditableMapFeatures } from "../../../app/composables/useEditableMapFeatures";
import { useMapIssueInteractions } from "../../../app/composables/useMapIssueInteractions";
import BaseLayers from "../../../app/components/map/MapBaseLayers.vue";
import IssueMap from "../../../app/components/map/Map.client.vue";
import type { MapIssue, Issue } from "../../../shared/types/Issue";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const point: Issue["geometry"] = { type: "Point", coordinates: [6, 52] };
const line: Issue["geometry"] = {
  type: "LineString",
  coordinates: [
    [6, 52],
    [6.1, 52.1],
  ],
};
const polygon: Issue["geometry"] = {
  type: "Polygon",
  coordinates: [
    [
      [6, 52],
      [6.1, 52],
      [6, 52.1],
      [6, 52],
    ],
  ],
};
const CATEGORY_COLOR = "#123456";

function issue(id = 1, geometry = point): MapIssue {
  return {
    id,
    title: "Onderwerp",
    geometry,
    tags: [],
    imageUrl: null,
    legend_id: 1,
    legend: {
      id: 1,
      name: "Categorie",
      color: CATEGORY_COLOR,
      description: "",
      created_at: "2026-01-01",
    },
  };
}

/** Een OpenLayers-feature zoals de kaart die bij een klik doorgeeft. */
function feature(
  id: number,
  geometry: Geometry = new Point(fromLonLat([6, 52])),
) {
  return new Feature({ id, geometry });
}

// ---------------------------------------------------------------------------
// Toestand die de kaart via Nuxt-composables leest
// ---------------------------------------------------------------------------

const selectedId = ref<number | null>(null);
const selectedIssue = ref<MapIssue | null>(null);
/** De onderwerpen die na filteren op de kaart staan. */
const selectedIssues = ref<MapIssue[]>([]);
const mobile = ref(false);
const editing = ref(false);
/** Of de gebruiker een nieuw onderwerp aan het tekenen is. */
const drawing = ref(false);
const zoom = ref(14);
const mapHeight = ref(600);
const mapWidth = ref(800);
const preferredLayer = ref("Licht");
const refit = vi.fn();
const navigate = vi.fn();
const query = { tag: "veilig", cat: "1" };
/** Wat de kaart doorgeeft aan useMapFocus. */
let focusPadding: { value: number[] };
let focusMapSize: { value: [number, number] };

/** Selecteer een onderwerp en zet de bewerkmodus aan. */
function editIssue(item = issue()) {
  selectedId.value = item.id;
  selectedIssue.value = item;
  editing.value = true;
}

// ---------------------------------------------------------------------------
// Stubs voor OpenLayers- en kaartonderdelen
// ---------------------------------------------------------------------------

const Container = defineComponent({ template: "<div><slot /></div>" });
const FeatureStub = defineComponent({
  props: ["properties"],
  template: "<div><slot /></div>",
});
const TileLayer = defineComponent({
  props: ["title", "visible", "baseLayer"],
  template: "<div><slot /></div>",
});
const VectorLayer = defineComponent({
  props: ["style"],
  template: "<div><slot /></div>",
});
const Select = defineComponent({
  props: ["style", "layers", "hitTolerance", "condition"],
  emits: ["select"],
  template: "<div />",
});
const Modify = defineComponent({
  props: ["features"],
  emits: ["modifyend"],
  template: "<div />",
});
const PointStub = defineComponent({
  props: ["coordinates"],
  template: "<div />",
});
const LineStub = defineComponent({
  props: ["coordinates"],
  template: "<div />",
});
const PolygonStub = defineComponent({
  props: ["coordinates"],
  template: "<div />",
});
/** MapAddFeature laat via `isDrawing` weten of er getekend wordt. */
const AddFeature = defineComponent({
  setup(_, { expose }) {
    expose({ isDrawing: drawing });
    return () => null;
  },
});
const SizeCalculator = defineComponent({
  props: ["modelValue"],
  emits: ["update:modelValue"],
  template: "<div><slot /></div>",
});
const Tooltips = defineComponent({ props: ["isDrawing"], template: "<div />" });
const ResetButton = defineComponent({
  emits: ["reset"],
  template: "<button @click=\"$emit('reset')\" />",
});

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let wrapper: VueWrapper;

function mountMap({ withSlots = false } = {}) {
  wrapper = mount(IssueMap, {
    slots: withSlots
      ? {
          "top-left-controls": "<b>Linksboven</b>",
          "bottom-left-controls": ({ mapWidth }: { mapWidth: number }) =>
            `Kaartbreedte ${mapWidth}`,
        }
      : {},
    global: {
      components: {
        MapBaseLayers: BaseLayers,
        MapIssueLayer: IssueLayer,
        MapIssueFeature,
      },
      stubs: {
        "ol-map": Container,
        "ol-view": true,
        MapControlContainer: Container,
        MapResetExtentControl: ResetButton,
        MapFilterSummary: true,
        SizeCalculator,
        MapAddFeature: AddFeature,
        "ol-tile-layer": TileLayer,
        OlSourceXYZ: true,
        OlSourceWMTS: true,
        "ol-vector-layer": VectorLayer,
        "ol-source-vector": Container,
        "ol-feature": FeatureStub,
        "ol-geom-point": PointStub,
        "ol-geom-line-string": LineStub,
        "ol-geom-polygon": PolygonStub,
        "ol-interaction-modify": Modify,
        MapAreas: true,
        "ol-attribution-control": true,
        MapTooltips: Tooltips,
        "ol-interaction-select": Select,
      },
    },
  });
}

/** De publieke API die ouders via een template-ref gebruiken. */
function mapApi() {
  return wrapper.vm as unknown as {
    refit: typeof refit;
    resetToOriginalExtent: () => void;
    preferredLayer: string;
  };
}

/** De stijl die de onderwerpenlaag voor een feature gebruikt, als lijst. */
function stylesFor(f: Feature): Style[] {
  const result = wrapper.getComponent(VectorLayer).props("style")(f);
  if (!result) return [];
  return Array.isArray(result) ? result : [result];
}

/** Titels van de achtergrondlagen die nu zichtbaar zijn. */
function visibleLayers() {
  return wrapper
    .findAllComponents(TileLayer)
    .filter((layer) => layer.props("visible"))
    .map((layer) => layer.props("title"));
}

function tileSource(component: "OlSourceXYZ" | "OlSourceWMTS", index: number) {
  return wrapper.findAllComponents({ name: component })[index]!;
}

/** Laat het paneel linksonder een nieuwe afmeting melden. */
async function resizeBottomLeftPanel(width: number, height: number) {
  wrapper
    .getComponent(SizeCalculator)
    .vm.$emit("update:modelValue", { width, height });
  await nextTick();
}

/** Laat de interactie Select een klik op deze features melden. */
function clickFeatures(...features: Feature[]) {
  wrapper.getComponent(Select).vm.$emit("select", { selected: features });
}

/** Zet een geometrie uit een onderwerp om naar een OpenLayers-geometrie op de kaart. */
function toMapGeometry(geometry: Issue["geometry"]) {
  const olGeometry =
    geometry.type === "Point"
      ? new Point(geometry.coordinates)
      : geometry.type === "LineString"
        ? new LineString(geometry.coordinates)
        : new Polygon(geometry.coordinates);
  return olGeometry.transform("EPSG:4326", "EPSG:3857");
}

/** Het eerste coördinaat van een geometrie, ongeacht het type. */
function firstCoordinate(geometry: Issue["geometry"]) {
  if (geometry.type === "Point") return geometry.coordinates;
  if (geometry.type === "LineString") return geometry.coordinates[0]!;
  return geometry.coordinates[0]![0]!;
}

async function setMapHeightAsShareOfWindow(share: number) {
  mapHeight.value = window.innerHeight * share;
  await nextTick();
}

beforeEach(() => {
  vi.clearAllMocks();
  selectedId.value = null;
  selectedIssue.value = null;
  selectedIssues.value = [issue()];
  mobile.value = false;
  editing.value = false;
  drawing.value = false;
  zoom.value = 14;
  mapHeight.value = 600;
  mapWidth.value = 800;
  preferredLayer.value = "Licht";

  // Nuxt importeert deze functies automatisch; in tests geven we ze zelf mee.
  for (const [name, value] of Object.entries({
    ref,
    computed,
    watch,
    useTemplateRef,
    shallowRef,
    useEditableMapFeatures,
    useMapIssueInteractions,
  }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("storeToRefs", (store: unknown) => store);
  vi.stubGlobal("useSelectedIssue", () => ({
    issue: selectedIssue,
    selectedId,
  }));
  vi.stubGlobal("useSelectedIssues", () => ({ selectedIssues }));
  vi.stubGlobal("useRoute", () => ({ query }));
  vi.stubGlobal("navigateTo", navigate);
  vi.stubGlobal("useMapLayerPreference", () => ({
    preferredLayer,
    watchLayerVisibility: vi.fn(),
  }));
  vi.stubGlobal("useVDisplay", () => ({ mobile }));
  vi.stubGlobal("useIsEditing", () => ({ isEditing: editing }));
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { map: { clusteringEnabled: false } },
  }));
  vi.stubGlobal("useMapView", () => ({ zoom }));
  vi.stubGlobal("useMapResize", () => ({ mapHeight, mapWidth }));
  vi.stubGlobal(
    "useMapFocus",
    (
      _map: unknown,
      padding: typeof focusPadding,
      size: typeof focusMapSize,
    ) => {
      focusPadding = padding;
      focusMapSize = size;
      return { refit };
    },
  );
});
afterEach(() => {
  wrapper?.unmount();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Kaart: onderwerpen", () => {
  it("geeft de eigenschappen van elk onderwerp mee aan zijn feature, behalve de geometrie", () => {
    selectedIssues.value = [issue(1), issue(2, line), issue(3, polygon)];
    mountMap();
    const properties = wrapper
      .findAllComponents(FeatureStub)
      .map((f) => f.props("properties"));
    expect(properties).toEqual(
      selectedIssues.value.map(({ geometry: _, ...rest }) => rest),
    );
  });

  it("zet de coördinaten van een punt om naar kaartcoördinaten (Web Mercator)", () => {
    mountMap();
    expect(wrapper.getComponent(PointStub).props("coordinates")).toEqual(
      fromLonLat([6, 52]),
    );
  });

  it("zet de coördinaten van een lijn om naar kaartcoördinaten", () => {
    selectedIssues.value = [issue(1, line)];
    mountMap();
    expect(wrapper.getComponent(LineStub).props("coordinates")).toEqual([
      fromLonLat([6, 52]),
      fromLonLat([6.1, 52.1]),
    ]);
  });

  it("zet de coördinaten van een vlak om naar kaartcoördinaten", () => {
    selectedIssues.value = [issue(1, polygon)];
    mountMap();
    expect(wrapper.getComponent(PolygonStub).props("coordinates")).toEqual([
      [
        fromLonLat([6, 52]),
        fromLonLat([6.1, 52]),
        fromLonLat([6, 52.1]),
        fromLonLat([6, 52]),
      ],
    ]);
  });

  it("toont alleen de onderwerpen die na filteren overblijven", async () => {
    mountMap();
    selectedIssues.value = [issue(2, line)];
    await nextTick();
    expect(wrapper.findAllComponents(FeatureStub)).toHaveLength(1);
    expect(wrapper.findComponent(PointStub).exists()).toBe(false);
  });
});

describe("Kaart: stijl van onderwerpen", () => {
  // Hoe elke stijl eruitziet staat in issueMapStyle.test.ts. Hier gaat het om
  // de selectie en het zoomniveau die de kaart meegeeft.

  it("tekent een niet-geselecteerd punt met een witte rand", () => {
    mountMap();
    const [style] = stylesFor(feature(1));
    expect((style!.getImage() as Circle).getStroke()!.getColor()).toBe("white");
    expect(style!.getZIndex()).toBe(1);
  });

  it("tekent het geselecteerde punt met een zwarte rand, bovenop", () => {
    selectedId.value = 1;
    mountMap();
    const [style] = stylesFor(feature(1));
    expect((style!.getImage() as Circle).getStroke()!.getColor()).toBe("black");
    expect(style!.getZIndex()).toBe(1000);
  });

  it("tekent de geselecteerde lijn met een zwarte rand", () => {
    selectedId.value = 1;
    selectedIssues.value = [issue(1, line)];
    mountMap();
    const lineFeature = feature(1, toMapGeometry(line));
    const [border, coloredLine] = stylesFor(lineFeature);
    expect(border!.getStroke()!.getColor()).toBe("black");
    expect(coloredLine!.getStroke()!.getColor()).toBe(CATEGORY_COLOR);
  });

  it("tekent het geselecteerde vlak met een zwarte rand", () => {
    selectedId.value = 1;
    selectedIssues.value = [issue(1, polygon)];
    mountMap();
    const [style] = stylesFor(feature(1, toMapGeometry(polygon)));
    expect(style!.getStroke()!.getColor()).toBe("black");
  });

  it("gebruikt het huidige zoomniveau", () => {
    const item = issue();
    item.legend.icon = "mdi-bike"; // icoon zonder afbeelding: cirkel van 3–7px
    selectedIssues.value = [item];
    mountMap();
    const radius = () =>
      (stylesFor(feature(1))[0]!.getImage() as Circle).getRadius();

    zoom.value = 8;
    expect(radius()).toBe(3); // uitgezoomd: kleinste cirkel

    zoom.value = 18;
    expect(radius()).toBe(7); // ingezoomd: grootste cirkel
  });

  it("tekent niets voor een feature waarvan het onderwerp is weggefilterd", async () => {
    mountMap();
    selectedIssues.value = [issue(2, line)];
    await nextTick();
    expect(stylesFor(feature(1))).toEqual([]);
  });
});

describe("Kaart: achtergrondlagen", () => {
  it("stapelt de lagen in de volgorde Licht, Fiets, Foto, Straatnamen", () => {
    mountMap();
    expect(
      wrapper.findAllComponents(TileLayer).map((layer) => layer.props("title")),
    ).toEqual(["Licht", "Fiets", "Foto", "Straatnamen"]);
  });

  it("toont alleen de voorkeurslaag", () => {
    mountMap();
    expect(visibleLayers()).toEqual(["Licht"]);
  });

  it("toont straatnamen over de luchtfoto", async () => {
    mountMap();
    preferredLayer.value = "Foto";
    await nextTick();
    expect(visibleLayers()).toEqual(["Foto", "Straatnamen"]);
  });

  it("verbergt de straatnamen weer bij een andere laag", async () => {
    mountMap();
    preferredLayer.value = "Foto";
    await nextTick();
    preferredLayer.value = "Fiets";
    await nextTick();
    expect(visibleLayers()).toEqual(["Fiets"]);
  });

  it("haalt de laag Licht bij PDOK", () => {
    mountMap();
    expect(tileSource("OlSourceXYZ", 0).attributes("url")).toContain(
      "service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs",
    );
    expect(tileSource("OlSourceXYZ", 0).attributes("attributions")).toContain(
      "Kadaster",
    );
  });

  it("haalt de laag Fiets bij CyclOSM", () => {
    mountMap();
    expect(tileSource("OlSourceXYZ", 1).attributes("url")).toContain(
      "tile-cyclosm",
    );
    expect(tileSource("OlSourceXYZ", 1).attributes("attributions")).toContain(
      "OpenStreetMap",
    );
  });

  it("haalt de luchtfoto bij PDOK, in de Nederlandse RD-projectie", () => {
    mountMap();
    const photo = tileSource("OlSourceWMTS", 0);
    expect(photo.attributes("url")).toBe(
      "https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0",
    );
    expect(photo.attributes("layer")).toBe("Actueel_ortho25");
    expect(photo.attributes("matrixset")).toBe("EPSG:28992");
    expect(photo.attributes("attributions")).toContain("Kadaster");
  });

  it("haalt de straatnamen bij PDOK, in de Nederlandse RD-projectie", () => {
    mountMap();
    const labels = tileSource("OlSourceWMTS", 1);
    expect(labels.attributes("url")).toBe(
      "https://service.pdok.nl/kadaster/brt-achtergrondkaart/wmts/v2_0",
    );
    expect(labels.attributes("layer")).toBe("labels");
    expect(labels.attributes("matrixset")).toBe("EPSG:28992");
  });

  it("behandelt straatnamen niet als achtergrond, maar als laag erover", () => {
    mountMap();
    expect(
      wrapper
        .findAllComponents(TileLayer)
        .map((layer) => [layer.props("title"), layer.props("baseLayer")]),
    ).toEqual([
      ["Licht", true],
      ["Fiets", true],
      ["Foto", true],
      ["Straatnamen", undefined],
    ]);
  });
});

describe("Kaart: bediening en publieke API", () => {
  it("toont de bediening uit de slots linksboven en linksonder", () => {
    mountMap({ withSlots: true });
    expect(wrapper.text()).toContain("Linksboven");
    expect(wrapper.text()).toContain("Kaartbreedte 800");
  });

  it("heeft zonder slot linksonder ook geen paneel linksonder", () => {
    mountMap();
    expect(wrapper.findComponent(SizeCalculator).exists()).toBe(false);
  });

  it("zoomt met de resetknop in 1 seconde uit naar het overzicht", async () => {
    mountMap();
    await wrapper.getComponent(ResetButton).trigger("click");
    expect(refit).toHaveBeenCalledWith({ overview: true, duration: 1000 });
  });

  it("laat een ouder ook via resetToOriginalExtent uitzoomen", () => {
    mountMap();
    mapApi().resetToOriginalExtent();
    expect(refit).toHaveBeenCalledWith({ overview: true, duration: 1000 });
  });

  it("laat een ouder refit van useMapFocus aanroepen", () => {
    mountMap();
    mapApi().refit({ overview: true });
    expect(refit).toHaveBeenCalledWith({ overview: true });
  });

  it("laat een ouder de gekozen achtergrondlaag lezen", async () => {
    mountMap();
    preferredLayer.value = "Foto";
    await nextTick();
    expect(mapApi().preferredLayer).toBe("Foto");
  });

  it("laat een ouder een andere achtergrondlaag kiezen", async () => {
    mountMap();
    mapApi().preferredLayer = "Fiets";
    await nextTick();
    expect(preferredLayer.value).toBe("Fiets");
    expect(visibleLayers()).toEqual(["Fiets"]);
  });

  it("geeft de actuele kaartafmetingen door aan useMapFocus", () => {
    mountMap();
    expect(focusMapSize.value).toEqual([800, 600]);
    mapWidth.value = 360;
    mapHeight.value = 240;
    expect(focusMapSize.value).toEqual([360, 240]);
  });

  describe("ruimte rond de onderwerpen bij inzoomen", () => {
    // De marge is [boven, rechts, onder, links] = [100, 50, 50, 50]. Het paneel
    // linksonder komt daar bij: links als het hoog is, onder als het breed is.

    it("houdt links ruimte vrij voor een hoog paneel", async () => {
      mountMap({ withSlots: true });
      await resizeBottomLeftPanel(100, 300);
      expect(focusPadding.value).toEqual([100, 50, 50, 50 + 100]);
      expect(refit).toHaveBeenCalled();
    });

    it("houdt onder ruimte vrij voor een breed paneel", async () => {
      mountMap({ withSlots: true });
      await resizeBottomLeftPanel(400, 120);
      expect(focusPadding.value).toEqual([100, 50, 50 + 120, 50]);
      expect(refit).toHaveBeenCalled();
    });
  });
});

describe("Kaart: onderwerp selecteren", () => {
  it("telt een klik binnen 5 pixels van een onderwerp op desktop", () => {
    mountMap();
    expect(wrapper.getComponent(Select).props("hitTolerance")).toBe(5);
  });

  it("telt een klik binnen 15 pixels van een onderwerp op mobiel", async () => {
    mountMap();
    mobile.value = true;
    await nextTick();
    expect(wrapper.getComponent(Select).props("hitTolerance")).toBe(15);
  });

  it("negeert de gebiedenlaag, want gebieden verwerken hun eigen klikken", () => {
    mountMap();
    const selectsFrom = wrapper.getComponent(Select).props("layers");
    expect(selectsFrom({ getClassName: () => "area-layer" })).toBe(false);
    expect(selectsFrom({ getClassName: () => "issues" })).toBe(true);
  });

  it("selecteert een aangeklikt onderwerp", () => {
    mountMap();
    clickFeatures(feature(1));
    expect(selectedId.value).toBe(1);
  });

  it("opent de pagina van het onderwerp en behoudt de filters", () => {
    mountMap();
    clickFeatures(feature(1));
    expect(navigate).toHaveBeenCalledWith({ path: "/kaart/1", query });
  });

  it("meldt de klik aan de ouder met feature-clicked", () => {
    mountMap();
    clickFeatures(feature(1));
    expect(wrapper.emitted("feature-clicked")).toHaveLength(1);
  });

  it("doet niets bij een klik op het al geselecteerde onderwerp", () => {
    selectedId.value = 1;
    mountMap();
    clickFeatures(feature(1));
    expect(navigate).not.toHaveBeenCalled();
  });

  it("doet niets bij een klik naast een onderwerp", () => {
    mountMap();
    clickFeatures();
    expect(navigate).not.toHaveBeenCalled();
  });

  describe("tijdens het tekenen van een nieuw onderwerp", () => {
    // MapAddFeature is pas na één tick via de template-ref bereikbaar.

    it("kan je geen bestaand onderwerp selecteren", async () => {
      drawing.value = true;
      mountMap();
      await nextTick();
      expect(wrapper.findComponent(Select).exists()).toBe(false);
    });

    it("laten de tooltips weten dat er getekend wordt", async () => {
      drawing.value = true;
      mountMap();
      await nextTick();
      expect(wrapper.getComponent(Tooltips).props("isDrawing")).toBe(true);
    });

    it("kan je na het tekenen weer selecteren", async () => {
      drawing.value = true;
      mountMap();
      await nextTick();
      drawing.value = false;
      await nextTick();
      expect(wrapper.findComponent(Select).exists()).toBe(true);
      expect(wrapper.getComponent(Tooltips).props("isDrawing")).toBe(false);
    });
  });
});

describe("Kaart: vorm van een onderwerp aanpassen", () => {
  it("kan niet zonder bewerkmodus", () => {
    selectedId.value = 1;
    selectedIssue.value = issue();
    mountMap();
    expect(wrapper.findComponent(Modify).exists()).toBe(false);
  });

  it("kan niet in de bewerkmodus zonder geselecteerd onderwerp", () => {
    editing.value = true;
    mountMap();
    expect(wrapper.findComponent(Modify).exists()).toBe(false);
  });

  it("kan in de bewerkmodus met een geselecteerd onderwerp", () => {
    editIssue();
    mountMap();
    expect(wrapper.findComponent(Modify).exists()).toBe(true);
  });

  it("kan niet tijdens het tekenen van een nieuw onderwerp", async () => {
    editIssue();
    mountMap();
    drawing.value = true;
    await nextTick();
    expect(wrapper.findComponent(Modify).exists()).toBe(false);
  });

  it.each([point, line, polygon])(
    "slaat een aangepast(e) $type op in het onderwerp en in de kaartlijst",
    (geometry) => {
      editIssue(issue(1, geometry));
      selectedIssues.value = [issue(1, geometry)];
      mountMap();

      wrapper.getComponent(Modify).vm.$emit("modifyend", {
        features: new Collection([new Feature(toMapGeometry(geometry))]),
      });

      const saved = selectedIssue.value!.geometry;
      expect(saved.type).toBe(geometry.type);
      // Terugvertaald van kaartcoördinaten naar lengte- en breedtegraad.
      expect(firstCoordinate(saved)[0]).toBeCloseTo(6);
      expect(firstCoordinate(saved)[1]).toBeCloseTo(52);
      expect(selectedIssues.value[0]!.geometry).toEqual(saved);
    },
  );

  it("negeert een aanpassing zonder feature en waarschuwt in de console", () => {
    editIssue();
    mountMap();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    wrapper
      .getComponent(Modify)
      .vm.$emit("modifyend", { features: new Collection() });

    expect(selectedIssue.value!.geometry).toEqual(point);
    expect(warn).toHaveBeenCalledWith("No feature modified");
    warn.mockRestore();
  });
});

describe("Kaart: compacte weergave op mobiel", () => {
  // Als het onderpaneel omhoog schuift, wordt de kaart lager. Dan verbergt de
  // kaart bediening: 'map-small' onder 45% en 'map-very-small' onder 35% van
  // de schermhoogte.

  it("is op desktop nooit compact", async () => {
    mountMap();
    await setMapHeightAsShareOfWindow(0.3);
    expect(wrapper.classes()).not.toContain("map-small");
    expect(wrapper.classes()).not.toContain("map-very-small");
  });

  it("is zeer compact onder 35% van de schermhoogte", async () => {
    mobile.value = true;
    mountMap();
    await setMapHeightAsShareOfWindow(0.3);
    expect(wrapper.classes()).toContain("map-small");
    expect(wrapper.classes()).toContain("map-very-small");
  });

  it("is compact tussen 35% en 45% van de schermhoogte", async () => {
    mobile.value = true;
    mountMap();
    await setMapHeightAsShareOfWindow(0.4);
    expect(wrapper.classes()).toContain("map-small");
    expect(wrapper.classes()).not.toContain("map-very-small");
  });

  it("is niet compact zolang de kaarthoogte onbekend (0) is", async () => {
    mobile.value = true;
    mountMap();
    await setMapHeightAsShareOfWindow(0);
    expect(wrapper.classes()).not.toContain("map-small");
  });
});
