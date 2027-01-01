// Tests voor useMapIssueInteractions: wat er gebeurt als je op de kaart een
// onderwerp aanklikt of de vorm ervan versleept.
//
// OpenLayers, Vue en useEditableMapFeatures zijn echt. Gemockt zijn de stores en
// Nuxt-functies, als losse refs die de test zelf zet:
// - useSelectedIssue: het gekozen onderwerp (selectedIssue) en zijn id;
// - useSelectedIssues: de onderwerpen die het filter toont, standaard alleen nr. 1;
// - useIsEditing: of bewerken aan staat;
// - useRoute: de filterquery in de URL, standaard ?tag=veilig&cat=2;
// - navigateTo: onthoudt waarheen genavigeerd wordt.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, ref, shallowRef, watch, toRaw } from "vue";
import { Collection, Feature } from "ol";
import { Point, LineString, Polygon, type SimpleGeometry } from "ol/geom";
import type { ModifyEvent } from "ol/interaction/Modify";
import VectorLayer from "ol/layer/Vector";
import type { Issue, MapIssue, NewIssue } from "../../shared/types/Issue";
import { useEditableMapFeatures } from "../../app/composables/useEditableMapFeatures";
import { useMapIssueInteractions } from "../../app/composables/useMapIssueInteractions";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const ORIGINAL_GEOMETRY: Issue["geometry"] = {
  type: "Point",
  coordinates: [6, 52],
};

function issue(id = 1): Issue {
  return {
    id,
    slug: `onderwerp-${id}`,
    title: "Onderwerp",
    description: "",
    geometry: structuredClone(ORIGINAL_GEOMETRY),
    tags: [],
    category_id: 1,
    imageUrl: null,
    created_at: new Date(),
    category: {
      id: 1,
      name: "Categorie",
      color: "red",
      description: "",
      created_at: "2026-01-01",
    },
  };
}

const newIssue: NewIssue = { title: "Nieuw", description: "", tags: [] };

// ---------------------------------------------------------------------------
// Mock-stores en hulpfuncties
// ---------------------------------------------------------------------------

const selectedId = ref<number | null>(null);
const selectedIssue = ref<Issue | NewIssue | null>(null);
const selectedIssues = ref<MapIssue[]>([]);
const editing = ref(false);
const navigate = vi.fn();
const onFeatureClicked = vi.fn();
const route = { query: {} as Record<string, string> };

const useInteractions = () => useMapIssueInteractions(onFeatureClicked);

/** Een aangeklikt kaartfeature van onderwerp `id`. */
const clickedFeature = (id: unknown) => new Feature({ id });

/**
 * Het einde van een sleepactie, waarbij het onderwerp de vorm `geometry`
 * (in lengte/breedte) heeft gekregen. De kaart werkt in Web Mercator.
 */
function dragEndedAt(geometry: SimpleGeometry): ModifyEvent {
  const onMap = geometry.clone().transform("EPSG:4326", "EPSG:3857");
  return { features: new Collection([new Feature(onMap)]) } as ModifyEvent;
}

const noFeatureDragged = () =>
  ({ features: new Collection<Feature>([]) }) as ModifyEvent;

/** Controleert dat alle coördinaten (op 7 decimalen) gelijk zijn. */
function expectSameCoordinates(actual: unknown, expected: unknown) {
  const actualFlat = [actual].flat(Infinity) as number[];
  const expectedFlat = [expected].flat(Infinity) as number[];
  expect(actualFlat).toHaveLength(expectedFlat.length);
  actualFlat.forEach((coordinate, index) =>
    expect(coordinate).toBeCloseTo(expectedFlat[index]!, 7),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  selectedId.value = null;
  selectedIssue.value = null;
  selectedIssues.value = [issue(1)];
  editing.value = false;
  route.query = { tag: "veilig", cat: "2" };
  for (const [name, value] of Object.entries({
    ref,
    computed,
    shallowRef,
    watch,
    useEditableMapFeatures,
  }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("storeToRefs", (store: unknown) => store);
  vi.stubGlobal("useSelectedIssue", () => ({
    issue: selectedIssue,
    selectedId,
  }));
  vi.stubGlobal("useSelectedIssues", () => ({ selectedIssues }));
  vi.stubGlobal("useIsEditing", () => ({ isEditing: editing }));
  vi.stubGlobal("useRoute", () => route);
  vi.stubGlobal("navigateTo", navigate);
});

afterEach(() => vi.unstubAllGlobals());

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("useMapIssueInteractions", () => {
  describe("een onderwerp aanklikken", () => {
    it("kiest het aangeklikte onderwerp", () => {
      useInteractions().onFeatureSelect(clickedFeature(2));
      expect(selectedId.value).toBe(2);
    });

    it("navigeert naar het onderwerp met de filterquery van dat moment", () => {
      const interactions = useInteractions();
      route.query = { tag: "nieuw", cat: "3" };
      interactions.onFeatureSelect(clickedFeature(2));
      expect(navigate).toHaveBeenCalledExactlyOnceWith({
        path: "/kaart/2",
        query: { tag: "nieuw", cat: "3" },
      });
    });

    it("gebruikt de slug als het onderwerp in de gefilterde lijst staat", () => {
      selectedIssues.value = [{ ...issue(1), slug: "fietsstraat-veilig" }];
      useInteractions().onFeatureSelect(clickedFeature(1));
      expect(navigate).toHaveBeenCalledWith({
        path: "/kaart/fietsstraat-veilig",
        query: route.query,
      });
    });

    it("laat de kaart weten dat er een onderwerp is aangeklikt", () => {
      useInteractions().onFeatureSelect(clickedFeature(2));
      expect(onFeatureClicked).toHaveBeenCalled();
    });

    it("doet niets bij een klik op het al gekozen onderwerp", () => {
      selectedId.value = 1;
      useInteractions().onFeatureSelect(clickedFeature(1));
      expect(navigate).not.toHaveBeenCalled();
      expect(onFeatureClicked).not.toHaveBeenCalled();
    });

    it("doet niets bij een klik zonder feature", () => {
      useInteractions().onFeatureSelect(undefined);
      expect(selectedId.value).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    // Alleen positieve gehele getallen zijn geldige onderwerpnummers.
    it.each([
      { id: "2", description: "een tekst" },
      { id: 0, description: "nul" },
      { id: 1.5, description: "een kommagetal" },
    ])("negeert een feature met als id $description", ({ id }) => {
      useInteractions().onFeatureSelect(clickedFeature(id));
      expect(selectedId.value).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    it("geeft elke kaart een eigen verzameling bewerkbare features", () => {
      const first = useInteractions();
      const second = useInteractions();
      expect(first.selectedFeatures.value).not.toBe(
        second.selectedFeatures.value,
      );
    });
  });

  describe("de gebiedslaag", () => {
    it("sluit de gebiedslaag uit van selectie", () => {
      const areaLayer = new VectorLayer({ className: "area-layer" });
      expect(useInteractions().isNotAreaLayer(areaLayer)).toBe(false);
    });

    it("laat andere lagen selecteerbaar", () => {
      expect(useInteractions().isNotAreaLayer(new VectorLayer())).toBe(true);
    });
  });

  describe("bewerken van de vorm", () => {
    it("staat aan als bewerken aan staat en het gekozen onderwerp geladen is", () => {
      editing.value = true;
      selectedId.value = 1;
      selectedIssue.value = issue(1);
      expect(useInteractions().modifyEnabled.value).toBe(true);
    });

    // Alleen een geladen, bestaand onderwerp dat ook gekozen is, mag je
    // verslepen, en alleen zolang bewerken aan staat.
    it.each([
      {
        situation: "bewerken uit staat",
        isEditing: false,
        id: 1,
        loaded: issue(1),
      },
      {
        situation: "er geen onderwerp gekozen is",
        isEditing: true,
        id: null,
        loaded: null,
      },
      {
        situation: "het geladen onderwerp nog een ander is",
        isEditing: true,
        id: 2,
        loaded: issue(1),
      },
      {
        situation: "het onderwerp nieuw is",
        isEditing: true,
        id: 1,
        loaded: newIssue,
      },
    ])("staat uit als $situation", ({ isEditing, id, loaded }) => {
      editing.value = isEditing;
      selectedId.value = id;
      selectedIssue.value = loaded;
      expect(useInteractions().modifyEnabled.value).toBe(false);
    });

    it("staat uit zolang er getekend wordt", () => {
      editing.value = true;
      selectedId.value = 1;
      selectedIssue.value = issue(1);
      const { modifyEnabled } = useMapIssueInteractions(
        onFeatureClicked,
        shallowRef(undefined),
        ref(true),
      );
      expect(modifyEnabled.value).toBe(false);
    });

    it("volgt het aan- en uitzetten van bewerken", () => {
      selectedId.value = 1;
      selectedIssue.value = issue(1);
      const { modifyEnabled } = useInteractions();
      editing.value = true;
      expect(modifyEnabled.value).toBe(true);
      editing.value = false;
      expect(modifyEnabled.value).toBe(false);
    });
  });

  describe("na het verslepen", () => {
    beforeEach(() => {
      selectedId.value = 1;
      selectedIssue.value = issue(1);
    });

    it.each([
      { kind: "punt", geometry: new Point([6, 52]) },
      {
        kind: "lijn",
        geometry: new LineString([
          [6, 52],
          [6.1, 52.1],
        ]),
      },
      {
        kind: "vlak",
        geometry: new Polygon([
          [
            [6, 52],
            [6.1, 52],
            [6, 52.1],
            [6, 52],
          ],
        ]),
      },
    ])(
      "schrijft een versleept $kind in lengte/breedte terug naar het gekozen onderwerp",
      ({ geometry }) => {
        useInteractions().onModifyEnd(dragEndedAt(geometry));
        const result = selectedIssue.value!.geometry!;
        expect(result.type).toBe(geometry.getType());
        expectSameCoordinates(result.coordinates, geometry.getCoordinates());
      },
    );

    it("werkt hetzelfde onderwerp in de gefilterde lijst bij", () => {
      selectedIssues.value = [issue(2), issue(1)];
      useInteractions().onModifyEnd(dragEndedAt(new Point([6.1, 52.1])));
      expect(selectedIssues.value[1]!.geometry).toEqual(
        selectedIssue.value!.geometry,
      );
    });

    it("laat andere onderwerpen in de gefilterde lijst ongemoeid", () => {
      selectedIssues.value = [issue(2), issue(1)];
      const otherBefore = structuredClone(toRaw(selectedIssues.value[0]));
      useInteractions().onModifyEnd(dragEndedAt(new Point([6.1, 52.1])));
      expect(selectedIssues.value[0]).toEqual(otherBefore);
    });

    it("werkt het gekozen onderwerp ook bij als het filter het niet toont", () => {
      selectedId.value = 7;
      selectedIssue.value = issue(7);
      selectedIssues.value = [issue(2)];
      useInteractions().onModifyEnd(dragEndedAt(new Point([0, 0])));
      expectSameCoordinates(selectedIssue.value.geometry!.coordinates, [0, 0]);
      expect(selectedIssues.value[0]!.geometry).toEqual(ORIGINAL_GEOMETRY);
    });

    it("laat de vorm ongemoeid en waarschuwt als er niets versleept is", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      useInteractions().onModifyEnd(noFeatureDragged());
      expect(selectedIssue.value!.geometry).toEqual(ORIGINAL_GEOMETRY);
      expect(warn).toHaveBeenCalledWith("No feature modified");
      warn.mockRestore();
    });
  });
});
