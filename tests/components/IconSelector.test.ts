// @vitest-environment jsdom
//
// Raster met iconen om uit te kiezen, met zoeken.
// Mocks: $fetch voor de lijst van de eigen server en het zoeken bij Iconify.
// De klok is gemockt, zodat de test bepaalt wanneer wachttijden voorbij zijn.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent } from "vue";
import { vueGlobals } from "../helpers/vue";
import { Field, uiStubs } from "../helpers/ui";
import IconSelector from "../../app/components/IconSelector.vue";

const wrappers: VueWrapper[] = [];

beforeEach(() => {
  vueGlobals();
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("IconSelector", () => {
  const ICON_COUNT = 40;
  const ICONS_PER_PAGE = 32;
  /** Zo lang wacht de keuzelijst na typen voordat hij Iconify doorzoekt. */
  const SEARCH_DELAY_MS = 300;

  /** Toont alleen de naam van het icoon. */
  const IconStub = defineComponent({
    name: "AppIconStub",
    props: ["icon"],
    template: "<span>{{ icon }}</span>",
  });
  const Tooltip = defineComponent({
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
  });

  const fetchMock = vi.fn();
  let wrapper: VueWrapper;

  /**
   * De MDI-lijst bevat 40 iconen mdi-bike-0 … mdi-bike-39. Iconify vindt
   * bij elke zoekvraag mdi:bike-1 en tabler:bike.
   */
  async function mountSelector(modelValue?: string) {
    const mdiIcons = Array.from({ length: ICON_COUNT }, (_, index) => ({
      name: `mdi-bike-${index}`,
      tags: [index % 2 ? "bike" : "transport"],
      aliases: ["cycle"],
    }));
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/icons/mdi"
        ? mdiIcons
        : { icons: ["mdi:bike-1", "tabler:bike"] },
    );
    vi.stubGlobal("$fetch", fetchMock);
    wrapper = mount(IconSelector, {
      props: { modelValue },
      global: {
        stubs: {
          ...uiStubs,
          VSelect: Field,
          VTooltip: Tooltip,
          VPagination: Field,
          VProgressCircular: true,
          AppIcon: IconStub,
        },
      },
    });
    wrappers.push(wrapper);
    await flushPromises();
  }

  /** De namen van de iconen die nu in het raster staan. */
  const shownIcons = () =>
    wrapper.findAllComponents(IconStub).map((icon) => icon.props("icon"));

  /** Typ een zoekterm en wacht tot de zoekvraag bij Iconify klaar is. */
  async function search(text: string) {
    // De eerste invoer is het zoekveld; tag en paginering zijn ook stubs met een invoer.
    await wrapper.get("input").setValue(text);
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS + 1);
    await flushPromises();
  }

  const chosenIcons = () =>
    wrapper.emitted("update:modelValue")?.map(([value]) => value) ?? [];

  it("toont de eerste pagina met 32 iconen", async () => {
    await mountSelector();
    expect(shownIcons()).toHaveLength(ICONS_PER_PAGE);
    expect(shownIcons()[0]).toBe("mdi-bike-0");
  });

  it("kiest een icoon met een klik", async () => {
    await mountSelector();
    await wrapper.findAll("button")[0]!.trigger("click");
    expect(chosenIcons()).toEqual(["mdi-bike-0"]);
  });

  it("maakt de keuze ongedaan bij een klik op het gekozen icoon", async () => {
    await mountSelector("mdi-bike-0");
    await wrapper.findAll("button")[0]!.trigger("click");
    expect(chosenIcons()).toEqual([undefined]);
  });

  it("toont een getypte Iconify-naam en de zoekresultaten van Iconify", async () => {
    await mountSelector();
    await search("tabler:bike");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.iconify.design/search",
      { query: { query: "tabler:bike", limit: 999 } },
    );
    // Eerst de getypte naam, dan de resultaten; mdi:bike-1 wordt mdi-bike-1.
    expect(shownIcons()).toEqual(["tabler:bike", "mdi-bike-1"]);
  });

  it("zoekt met een gekozen tag alleen binnen die tag", async () => {
    await mountSelector();
    // De tweede invoer is de tag; alleen de even nummers hebben "transport".
    await wrapper.findAll("input")[1]!.setValue("transport");
    await search("bike-1");
    expect(shownIcons()).toEqual([
      "mdi-bike-10",
      "mdi-bike-12",
      "mdi-bike-14",
      "mdi-bike-16",
      "mdi-bike-18",
    ]);
  });

  it("negeert spaties rond de zoekterm", async () => {
    await mountSelector();
    await wrapper.findAll("input")[1]!.setValue("transport");
    await search(" bike-10 ");
    expect(shownIcons()).toEqual(["mdi-bike-10"]);
  });

  it("toont weer alle iconen na het wissen van de zoekterm", async () => {
    await mountSelector();
    await search("tabler:bike");
    await search("");
    expect(shownIcons()).toHaveLength(ICONS_PER_PAGE);
  });
});
