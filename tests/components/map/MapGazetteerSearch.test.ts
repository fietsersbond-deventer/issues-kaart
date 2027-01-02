// @vitest-environment jsdom
//
// Tests voor het zoekveld op de kaart (MapGazetteerSearch.vue). De component is
// echt; de Vuetify-onderdelen zijn vervangen door eenvoudige stubs die alleen
// hun slots tonen. Het menu met resultaten staat daardoor altijd open.
//
// Gemockt zijn:
// - LocationIQSearchProvider.search: de locatiezoeker, geeft standaard niets;
// - $fetch: de zoekvraag naar onderwerpen, geeft standaard niets;
// - tryCoordinateProviders: herkent standaard geen coördinaten (null);
// - useCurrentArea: het gebied van deze instantie, [6, 52, 7, 53].
// De klok is gemockt, zodat de test zelf bepaalt wanneer de wachttijd voorbij is.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, h } from "vue";
import Gazetteer from "../../../app/components/map/MapGazetteerSearch.vue";
import { vueGlobals } from "../../helpers/vue";
import { Button, Field } from "../../helpers/ui";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

/** Zo lang wacht het zoekveld na de laatste toetsaanslag. */
const SEARCH_DELAY_MS = 1000;

/** Het gebied van deze instantie: [west, zuid, oost, noord]. */
const AREA_BBOX = [6, 52, 7, 53];

const park = { id: "a", label: "Park, Deventer", lat: 52, lon: 6 };
const routeIssue = { id: 7, slug: "fietsroute", label: "Route" };

// ---------------------------------------------------------------------------
// Stubs en mock-diensten
// ---------------------------------------------------------------------------

const locationSearch = vi.fn();
const issueSearch = vi.fn();
const navigateTo = vi.fn();

const Menu = defineComponent({
  name: "VMenu",
  props: ["modelValue"],
  emits: ["update:modelValue"],
  setup(_, { slots }) {
    return () =>
      h("div", [slots.activator?.({ props: {} }), slots.default?.()]);
  },
});
const List = defineComponent({
  name: "VList",
  setup(_, { slots }) {
    return () => h("div", slots.default?.());
  },
});
const ListItem = defineComponent({
  name: "VListItem",
  setup(_, { slots }) {
    return () =>
      h("div", [slots.prepend?.(), slots.title?.(), slots.default?.()]);
  },
});

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let wrapper: VueWrapper;

function mountGazetteer() {
  wrapper = mount(Gazetteer, {
    global: {
      provide: { map: {} },
      stubs: {
        VMenu: Menu,
        VTextField: Field,
        VBtn: Button,
        VList: List,
        VListItem: ListItem,
        VListSubheader: true,
        VProgressCircular: true,
        VIcon: true,
        VTooltip: true,
        MapSearchResultIcon: true,
        MapSearchResultPreview: true,
      },
    },
  });
}

/** Typ tekst in het zoekveld, zonder op de wachttijd te wachten. */
async function type(text: string) {
  await wrapper.get("input").setValue(text);
  await flushPromises();
}

/** Laat de klok `ms` milliseconden doorlopen. */
async function wait(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await flushPromises();
}

/** Typ tekst en wacht tot de zoekvraag klaar is. */
async function searchFor(text: string) {
  await type(text);
  await wait(SEARCH_DELAY_MS);
}

async function clickSearchButton() {
  await wrapper.get("button").trigger("click");
}

/** De keuzes die het zoekveld via v-model aan de parent doorgaf. */
function chosenLocations() {
  return wrapper.emitted("update:modelValue")?.map(([value]) => value) ?? [];
}

beforeEach(() => {
  vueGlobals();
  vi.useFakeTimers();
  locationSearch.mockReset().mockResolvedValue([]);
  issueSearch.mockReset().mockResolvedValue([]);
  navigateTo.mockReset();
  vi.stubGlobal("LocationIQSearchProvider", { search: locationSearch });
  vi.stubGlobal("tryCoordinateProviders", vi.fn().mockResolvedValue(null));
  vi.stubGlobal("useCurrentArea", () => ({ bbox: AREA_BBOX }));
  vi.stubGlobal("$fetch", issueSearch);
  vi.stubGlobal("navigateTo", navigateTo);
  vi.stubGlobal("useMatomoTracking", () => ({ trackSiteSearch: vi.fn() }));
  mountGazetteer();
});

afterEach(() => {
  wrapper.unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Zoekveld: wanneer er gezocht wordt", () => {
  it("zoekt niet zolang de gebruiker binnen een seconde doortypt", async () => {
    await type("par");
    await wait(800);
    await type("park");
    await wait(SEARCH_DELAY_MS - 1);
    expect(locationSearch).not.toHaveBeenCalled();
  });

  it("zoekt één keer, een seconde na de laatste toetsaanslag, met de laatste tekst", async () => {
    await type("par");
    await wait(800);
    await searchFor("park");
    expect(locationSearch.mock.calls.map(([query]) => query)).toEqual(["park"]);
  });

  it("zoekt alleen in Nederland, binnen het gebied van deze instantie", async () => {
    await searchFor("park");
    expect(locationSearch).toHaveBeenCalledWith(
      "park",
      expect.objectContaining({
        countrycodes: "nl",
        bbox: { west: 6, south: 52, east: 7, north: 53 },
      }),
    );
  });

  it("breekt een lopende zoekvraag af als de tekst verandert", async () => {
    let signal: AbortSignal | undefined;
    locationSearch.mockImplementationOnce(
      (_query, params: GazetteerSearchParams) => {
        signal = params.signal;
        return new Promise(() => {}); // blijft bezig
      },
    );
    await searchFor("par");
    expect(signal?.aborted).toBe(false);

    await type("park");
    expect(signal?.aborted).toBe(true);
  });

  it("vraagt de zoekdiensten niets bij een herkende coördinaat", async () => {
    vi.stubGlobal(
      "tryCoordinateProviders",
      vi.fn().mockResolvedValue([{ id: "c", label: "52, 6", lat: 52, lon: 6 }]),
    );
    await searchFor("52, 6");
    expect(locationSearch).not.toHaveBeenCalled();
  });
});

describe("Zoekveld: resultaten tonen", () => {
  it("toont de gevonden locaties", async () => {
    locationSearch.mockResolvedValueOnce([park]);
    await searchFor("park");
    expect(wrapper.text()).toContain("Park, Deventer");
  });

  it("toont geen tooltip bij een lang label", async () => {
    locationSearch.mockResolvedValueOnce([
      { ...park, label: "Grote Synagoge, Prinsenplaats, Bergkwartier" },
    ]);
    await searchFor("synagoge");
    expect(wrapper.html()).not.toContain("v-tooltip");
  });

  it("toont de opgemaakte HTML-versie van een label als die er is", async () => {
    locationSearch.mockResolvedValueOnce([
      { ...park, labelHtml: "<b>Park</b>" },
    ]);
    await searchFor("park");
    expect(wrapper.html()).toContain("<b>Park</b>");
  });

  it("toont een herkende coördinaat direct als resultaat", async () => {
    vi.stubGlobal(
      "tryCoordinateProviders",
      vi.fn().mockResolvedValue([{ id: "c", label: "52, 6", lat: 52, lon: 6 }]),
    );
    await type("52, 6");
    expect(wrapper.text()).toContain("52, 6");
  });

  it("meldt het als er niets gevonden is", async () => {
    await searchFor("niks");
    expect(wrapper.text()).toContain("Geen resultaten gevonden");
    expect(wrapper.text()).not.toContain("Adressen zoeken lukt nu niet");
  });

  it("meldt het als adressen zoeken mislukt, in plaats van dat er niets gevonden is", async () => {
    locationSearch.mockRejectedValueOnce(new Error("403"));
    await searchFor("park");
    expect(wrapper.text()).toContain("Adressen zoeken lukt nu niet");
    expect(wrapper.text()).not.toContain("Geen resultaten gevonden");
  });

  it("toont gevonden onderwerpen ook als adressen zoeken mislukt", async () => {
    locationSearch.mockRejectedValueOnce(new Error("403"));
    issueSearch.mockResolvedValueOnce([{ ...routeIssue, title: "Fietsroute" }]);
    await searchFor("route");
    expect(wrapper.text()).toContain("Fietsroute");
    expect(wrapper.text()).toContain("Adressen zoeken lukt nu niet");
  });

  it("haalt de melding weg bij een nieuwe zoekvraag", async () => {
    locationSearch.mockRejectedValueOnce(new Error("403"));
    await searchFor("park");
    await type("parkweg");
    expect(wrapper.text()).not.toContain("Adressen zoeken lukt nu niet");
  });

  it("toont een kaartje van het resultaat waar de muis boven hangt", async () => {
    locationSearch.mockResolvedValueOnce([park]);
    await searchFor("park");
    await wrapper.getComponent(ListItem).trigger("mouseenter");
    expect(wrapper.html()).toContain("map-search-result-preview-stub");
  });

  it("wist de resultaten als het zoekveld leeg wordt", async () => {
    locationSearch.mockResolvedValueOnce([park]);
    await searchFor("park");
    await type("");
    expect(wrapper.text()).not.toContain("Park");
  });
});

describe("Zoekveld: een resultaat kiezen", () => {
  it("kiest met de zoekknop de eerste locatie", async () => {
    locationSearch.mockResolvedValueOnce([park]);
    await searchFor("park");
    await clickSearchButton();
    expect(chosenLocations()).toEqual([park]);
  });

  it("kiest een aangeklikte locatie", async () => {
    locationSearch.mockResolvedValueOnce([park]);
    await searchFor("park");
    await wrapper.getComponent(ListItem).trigger("click");
    expect(chosenLocations()).toEqual([park]);
  });

  it("opent met de zoekknop een gevonden onderwerp, via zijn slug", async () => {
    issueSearch.mockResolvedValueOnce([routeIssue]);
    await searchFor("route");
    await clickSearchButton();
    expect(navigateTo).toHaveBeenCalledWith("/kaart/fietsroute");
  });

  it("geeft een gevonden onderwerp voorrang boven gevonden locaties", async () => {
    locationSearch.mockResolvedValueOnce([park]);
    issueSearch.mockResolvedValueOnce([routeIssue]);
    await searchFor("park");
    await clickSearchButton();
    expect(navigateTo).toHaveBeenCalledWith("/kaart/fietsroute");
    expect(chosenLocations()).toEqual([]);
  });

  it("maakt het zoekveld leeg als de parent de keuze wist", async () => {
    await searchFor("park");
    await wrapper.setProps({ modelValue: park });
    await wrapper.setProps({ modelValue: undefined });
    expect((wrapper.get("input").element as HTMLInputElement).value).toBe("");
  });
});
