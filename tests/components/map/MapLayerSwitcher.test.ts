// @vitest-environment jsdom
//
// Tests voor de keuze van de kaartlaag (LayerSwitcher.vue) met echte
// voorbeeldkaartjes (LayerPreview). De OpenLayers-onderdelen zijn vervangen
// door lege stubs; useMapViewState is nep en geeft een vaste kaartweergave.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { mount, type VueWrapper } from "@vue/test-utils";
import LayerPreview from "../../../app/components/map/MapLayerPreview.client.vue";
import LayerSwitcher from "../../../app/components/map/MapLayerSwitcher.vue";
import MapLayerSources from "../../../app/components/map/MapLayerSources.vue";
import defaultMapLayers from "../../../shared/mapLayers.json";

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let wrapper: VueWrapper;

function mountSwitcher(selectedLayer: string) {
  wrapper = mount(LayerSwitcher, {
    props: { modelValue: selectedLayer },
    global: {
      components: { MapLayerPreview: LayerPreview, MapLayerSources },
      stubs: {
        "ol-map": { template: "<div><slot /></div>" },
        "ol-view": true,
        "ol-tile-layer": { template: "<div><slot /></div>" },
        "ol-source-xyz": true,
        "ol-source-tile-wms": true,
        "ol-source-wmts": true,
      },
    },
  });
}

function layerButton(name: string) {
  return wrapper.get(`[aria-label="Kaartlaag ${name}"]`);
}

/** De lagen die via v-model aan de ouder zijn doorgegeven. */
function chosenLayers() {
  return wrapper.emitted("update:modelValue")?.map(([value]) => value) ?? [];
}

beforeEach(() => {
  vi.stubGlobal("useMapLayers", () => defaultMapLayers.layers);
  vi.stubGlobal("useMapViewState", () => ({
    center: ref([0, 0]),
    zoom: ref(12),
    rotation: ref(0),
  }));
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("LayerSwitcher", () => {
  it("toont de lagen Licht, Fiets en Foto als knoppen", () => {
    mountSwitcher("Licht");
    const labels = wrapper
      .findAll('[role="button"]')
      .map((button) => button.attributes("aria-label"));
    expect(labels).toEqual([
      "Kaartlaag Licht",
      "Kaartlaag Fiets",
      "Kaartlaag Foto",
    ]);
  });

  it("markeert alleen de gekozen laag als ingedrukt", () => {
    mountSwitcher("Licht");
    expect(layerButton("Licht").attributes("aria-pressed")).toBe("true");
    expect(layerButton("Fiets").attributes("aria-pressed")).toBe("false");
  });

  it("kiest een laag met een klik", async () => {
    mountSwitcher("Licht");
    await layerButton("Fiets").trigger("click");
    expect(chosenLayers()).toEqual(["Fiets"]);
  });

  it.each([{ key: "Enter" }, { key: " " }])(
    "kiest een laag met de toets '$key'",
    async ({ key }) => {
      mountSwitcher("Licht");
      await layerButton("Foto").trigger("keydown", { key });
      expect(chosenLayers()).toEqual(["Foto"]);
    },
  );
});
