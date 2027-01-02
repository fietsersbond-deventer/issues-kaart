// @vitest-environment jsdom
//
// MapSearch: het zoekveld dat de kaart naar een gekozen locatie verplaatst. Mocks:
// Vuetify, het zoekveld zelf (MapGazetteerSearch) en de OpenLayers-view.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import Search from "../../../app/components/map/MapSearch.vue";
import { transformBboxToOpenLayers } from "../../../app/utils/getIssuesBbox";

const stubs = {
  ...uiStubs,
  VIcon: defineComponent({
    props: ["icon"],
    template: '<span class="test-icon">{{ icon }}<slot /></span>',
  }),
};

const wrappers: VueWrapper[] = [];

beforeEach(() => {
  vueGlobals();
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("zoekveld op de kaart", () => {
  const focusGazetteer = vi.fn();
  const Gazetteer = defineComponent({
    name: "GazetteerBoundary",
    emits: ["update:modelValue"],
    setup(_, { expose }) {
      expose({ focus: focusGazetteer });
    },
    template: "<div />",
  });

  /** De OpenLayers-view: fit en animate onthouden alleen hun aanroep. */
  let view: {
    fit: ReturnType<typeof vi.fn>;
    animate: ReturnType<typeof vi.fn>;
    getZoom: () => number;
  };
  let wrapper: VueWrapper;

  /** Een bounding box van een hele graad rond Deventer: groot genoeg om op in te passen. */
  const road = {
    label: "Road",
    lat: 52.5,
    lon: 6.5,
    boundingbox: { south: 52, west: 6, north: 53, east: 7 },
  };
  /** Een exact adres: de bounding box is maar 0,0001° (zo'n 10 m) breed. */
  const address = {
    label: "Address",
    lat: 52.25,
    lon: 6.16,
    boundingbox: { south: 52.25, west: 6.16, north: 52.2501, east: 6.1601 },
  };

  beforeEach(() => {
    vi.stubGlobal("transformBboxToOpenLayers", transformBboxToOpenLayers);
    view = { fit: vi.fn(), animate: vi.fn(), getZoom: () => 12 };
    focusGazetteer.mockReset();
    wrapper = mount(Search, {
      global: {
        provide: { map: { getView: () => view } },
        stubs: {
          ...stubs,
          MapGazetteerSearch: Gazetteer,
          VExpandXTransition: Slot,
        },
      },
    });
    wrappers.push(wrapper);
  });

  function isSearchVisible() {
    return !(wrapper.get(".search-card").attributes("style") ?? "").includes(
      "display: none",
    );
  }

  async function openSearch() {
    await wrapper.get("button").trigger("click");
  }

  async function choose(result: object) {
    wrapper.getComponent(Gazetteer).vm.$emit("update:modelValue", result);
    await flushPromises();
  }

  it("is verborgen tot de gebruiker op de zoekknop klikt", async () => {
    expect(isSearchVisible()).toBe(false);
    await openSearch();
    expect(isSearchVisible()).toBe(true);
  });

  it("geeft het zoekveld focus zodra het uitklapt", async () => {
    expect(focusGazetteer).not.toHaveBeenCalled();
    await openSearch();
    await flushPromises();
    expect(focusGazetteer).toHaveBeenCalledOnce();
  });

  it("past de kaart in op de bounding box van een gekozen resultaat", async () => {
    await openSearch();
    await choose(road);
    expect(view.fit).toHaveBeenCalledWith(
      transformBboxToOpenLayers([6, 52, 7, 53]),
      expect.objectContaining({ maxZoom: 18 }),
    );
    expect(view.animate).not.toHaveBeenCalled();
  });

  it("klapt het zoekveld in nadat een resultaat is gekozen", async () => {
    await openSearch();
    await choose(road);
    expect(isSearchVisible()).toBe(false);
  });

  it("zoomt in op het punt als de bounding box kleiner is dan ongeveer 50 meter", async () => {
    await openSearch();
    await choose(address);
    expect(view.fit).not.toHaveBeenCalled();
    expect(view.animate).toHaveBeenCalledWith(
      expect.objectContaining({ zoom: 17 }),
    );
  });
});
