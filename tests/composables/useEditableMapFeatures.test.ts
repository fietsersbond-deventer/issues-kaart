// Tests voor useEditableMapFeatures: de verzameling met het ene onderwerp dat
// de kaart mag laten bewerken. OpenLayers en Vue zijn echt; alleen de
// Nuxt-auto-imports `watch` en `shallowRef` worden als globals gezet.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref, shallowRef, watch, type EffectScope } from "vue";
import Feature from "ol/Feature";
import { Point, LineString, Polygon } from "ol/geom";
import VectorSource from "ol/source/Vector";
import { useEditableMapFeatures } from "../../app/composables/useEditableMapFeatures";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const SELECTED_ID = 125;
const OTHER_ID = 126;

type EditableGeometry = Point | LineString | Polygon;

function issueFeature(
  id: number,
  geometry: EditableGeometry = new Point([0, 0]),
) {
  return new Feature<EditableGeometry>({ id, geometry });
}

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

let scope: EffectScope;

/**
 * Start de composable met een bron met `features`, het gekozen onderwerp
 * SELECTED_ID en bewerken aan of uit. Geeft de invoer-refs en een functie die
 * de bewerkbare features als lijst geeft.
 */
function setup({
  features = [] as Feature<EditableGeometry>[] | undefined,
  enabled = true,
} = {}) {
  const source = shallowRef<
    VectorSource<Feature<EditableGeometry>> | undefined
  >(features && new VectorSource({ features }));
  const selectedId = ref<number | null>(SELECTED_ID);
  const editingEnabled = ref(enabled);
  const collection = scope.run(() =>
    useEditableMapFeatures(source, selectedId, editingEnabled),
  )!;
  const editable = () => collection.value.getArray();
  return { source, selectedId, enabled: editingEnabled, editable };
}

beforeEach(() => {
  vi.stubGlobal("watch", watch);
  vi.stubGlobal("shallowRef", shallowRef);
  scope = effectScope();
});

afterEach(() => {
  scope.stop();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("useEditableMapFeatures", () => {
  describe("bewerken aan- en uitzetten", () => {
    // Bij elk soort geometrie (punt, lijn, vlak).
    it.each([
      { kind: "punt", geometry: new Point([0, 0]) },
      {
        kind: "lijn",
        geometry: new LineString([
          [0, 0],
          [10, 10],
        ]),
      },
      {
        kind: "vlak",
        geometry: new Polygon([
          [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 0],
          ],
        ]),
      },
    ])(
      "maakt een $kind alleen bewerkbaar zolang bewerken aan staat",
      ({ geometry }) => {
        const feature = issueFeature(SELECTED_ID, geometry);
        const { enabled, editable } = setup({
          features: [feature],
          enabled: false,
        });
        expect(editable()).toEqual([]);
        enabled.value = true;
        expect(editable()).toEqual([feature]);
        enabled.value = false;
        expect(editable()).toEqual([]);
      },
    );

    it("maakt het onderwerp weer bewerkbaar als bewerken na tekenen opnieuw aan gaat", () => {
      const feature = issueFeature(SELECTED_ID);
      const { enabled, editable } = setup({ features: [feature] });
      enabled.value = false; // tekenen of annuleren
      enabled.value = true;
      expect(editable()).toEqual([feature]);
    });
  });

  describe("de bron", () => {
    it("is leeg zolang er nog geen bron is", () => {
      const { editable } = setup({ features: undefined });
      expect(editable()).toEqual([]);
    });

    it("vindt alleen het gekozen onderwerp in een later geladen bron", () => {
      const selected = issueFeature(SELECTED_ID);
      const { source, editable } = setup({ features: undefined });
      source.value = new VectorSource({
        features: [selected, issueFeature(OTHER_ID)],
      });
      expect(editable()).toEqual([selected]);
    });

    it("laat het onderwerp één keer in de verzameling als zijn geometrie verandert", () => {
      const selected = issueFeature(SELECTED_ID);
      const { editable } = setup({ features: [selected] });
      (selected.getGeometry() as Point).setCoordinates([2, 2]);
      expect(editable()).toEqual([selected]);
    });

    it("is leeg nadat het onderwerp uit de bron is verwijderd", () => {
      const selected = issueFeature(SELECTED_ID);
      const { source, editable } = setup({ features: [selected] });
      source.value!.removeFeature(selected);
      expect(editable()).toEqual([]);
    });

    it("neemt een vervangend feature van hetzelfde onderwerp over", () => {
      const selected = issueFeature(SELECTED_ID);
      const { source, editable } = setup({ features: [selected] });
      source.value!.removeFeature(selected);
      const replacement = issueFeature(SELECTED_ID, new Point([3, 3]));
      source.value!.addFeature(replacement);
      expect(editable()).toEqual([replacement]);
    });

    it("luistert niet meer naar een vervangen bron", () => {
      const { source, editable } = setup({
        features: [issueFeature(SELECTED_ID)],
      });
      const oldSource = source.value!;
      source.value = new VectorSource();
      expect(editable()).toEqual([]);
      expect(oldSource.hasListener("change")).toBe(false);
    });

    it("luistert niet meer naar de bron als de composable stopt", () => {
      const { source } = setup({ features: [issueFeature(SELECTED_ID)] });
      scope.stop();
      expect(source.value!.hasListener("change")).toBe(false);
    });
  });

  describe("het gekozen onderwerp", () => {
    it("volgt een ander gekozen onderwerp", () => {
      const other = issueFeature(OTHER_ID);
      const { selectedId, editable } = setup({
        features: [issueFeature(SELECTED_ID), other],
      });
      selectedId.value = OTHER_ID;
      expect(editable()).toEqual([other]);
    });

    it("is leeg als er geen onderwerp gekozen is", () => {
      const { selectedId, editable } = setup({
        features: [issueFeature(SELECTED_ID)],
      });
      selectedId.value = null;
      expect(editable()).toEqual([]);
    });
  });
});
