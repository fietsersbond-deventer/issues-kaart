// @vitest-environment jsdom
//
// Tests voor de keuze van de kaartlaag (LayerSwitcher.vue) met echte
// voorbeeldkaartjes (LayerPreview). De OpenLayers-onderdelen zijn vervangen
// door lege stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, createSSRApp, h, nextTick, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { mount, type VueWrapper } from "@vue/test-utils";
import LayerPreview from "../../../app/components/map/MapLayerPreview.client.vue";
import LayerSwitcher from "../../../app/components/map/MapLayerSwitcher.vue";
import MapLayerSources from "../../../app/components/map/MapLayerSources.vue";
import MapLegendDescription from "../../../app/components/map/MapLegendDescription.vue";
import MapLayerButton from "../../../app/components/map/MapLayerButton.vue";
import { useMapLayerPreference } from "../../../app/composables/useMapLayerPreference";
import type { MapLayer } from "../../../shared/types/MapLayer";
import defaultMapLayers from "../../../shared/mapLayers.json";

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let wrapper: VueWrapper;
let overlays: MapLayer[];
/** De labels van de lagen die over de achtergrond aan staan. */
const activeOverlays = ref<string[]>([]);

function mountSwitcher(selectedLayer: string) {
  wrapper = mount(LayerSwitcher, {
    props: { modelValue: selectedLayer },
    global: {
      components: {
        MapLayerButton,
        MapLayerPreview: LayerPreview,
        MapLayerSources,
        MapLegendDescription,
      },
      stubs: {
        VBtn: { template: "<button><slot /></button>" },
        VCard: { template: "<div><slot /></div>" },
        // Toont zowel de knop als de uitleg.
        VMenu: {
          template: '<div><slot name="activator" :props="{}" /><slot /></div>',
        },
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

/** De lagen die via v-model aan de parent zijn doorgegeven. */
function chosenLayers() {
  return wrapper.emitted("update:modelValue")?.map(([value]) => value) ?? [];
}

beforeEach(() => {
  vi.stubGlobal("useMapLayers", () => defaultMapLayers.layers);
  overlays = defaultMapLayers.overlays as MapLayer[];
  activeOverlays.value = [];
  vi.stubGlobal("useMapOverlays", () => ({ overlays, activeOverlays }));
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { map: { centerLat: "52", centerLon: "6" } },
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
  it("toont eerst de achtergronden en dan de overlays als knoppen", () => {
    mountSwitcher("Licht");
    const labels = wrapper
      .findAll('[role="button"]')
      .map((button) => button.attributes("aria-label"));
    expect(labels).toEqual([
      "Kaartlaag Licht",
      "Kaartlaag Fiets",
      "Kaartlaag Foto",
      "Kaartlaag Fietspaden",
      "Kaartlaag Fietsongeval",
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

  it("zet overlays los van elkaar aan en uit", async () => {
    mountSwitcher("Licht");
    await layerButton("Fietspaden").trigger("click");
    await layerButton("Fietsongeval").trigger("click");
    expect(activeOverlays.value).toEqual(["Fietspaden", "Fietsongeval"]);
    expect(layerButton("Fietspaden").attributes("aria-pressed")).toBe("true");

    await layerButton("Fietspaden").trigger("click");
    expect(activeOverlays.value).toEqual(["Fietsongeval"]);
    expect(layerButton("Fietspaden").attributes("aria-pressed")).toBe("false");
    expect(chosenLayers()).toEqual([]); // de achtergrond blijft gelijk
  });

  it("toont een overlay over de eerste achtergrond", () => {
    mountSwitcher("Foto");
    const preview =
      layerButton("Fietspaden").findAllComponents(MapLayerSources);
    expect(preview.map((source) => source.props("layer").label)).toEqual([
      "Licht",
      "Fietspaden",
    ]);
  });

  it("toont uitleg bij een laag zonder die laag aan te zetten", async () => {
    const [paths, accidents] = overlays;
    overlays = [
      { ...paths!, description: "Uit OpenStreetMap" },
      { ...accidents!, description: undefined },
    ];
    mountSwitcher("Licht");
    expect(layerButton("Fietspaden").text()).toContain("Uit OpenStreetMap");
    expect(layerButton("Fietsongeval").find("button").exists()).toBe(false);

    await layerButton("Fietspaden").get("button").trigger("click");
    expect(activeOverlays.value).toEqual([]);
  });

  it("markeert na herladen de onthouden achtergrond", async () => {
    vi.stubGlobal("computed", computed);
    const createPage = () =>
      createSSRApp({
        setup() {
          const { preferredLayer } = useMapLayerPreference();
          return () => h(LayerSwitcher, { modelValue: preferredLayer.value });
        },
      }).component("MapLayerButton", {
        props: ["layer", "active"],
        render() {
          return h("div", { class: { active: this.active } }, this.layer.label);
        },
      });
    const page = document.createElement("div");
    page.innerHTML = await renderToString(createPage());
    expect(page.querySelector(".active")!.textContent).toBe("Licht");

    // De server kent de keuze niet; de browser neemt zijn HTML over.
    sessionStorage.setItem("preferred-map-layer", "Foto");
    const app = createPage();
    app.mount(page);
    await nextTick();
    expect(page.querySelector(".active")?.textContent).toBe("Foto");
    app.unmount();
    sessionStorage.clear();
  });
});
