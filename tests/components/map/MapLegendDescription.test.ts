// @vitest-environment jsdom
//
// MapLegendDescription: de toelichting bij een categorie of tag. Vuetify is
// vervangen door stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, ref, type Component } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import Legend from "../../../app/components/map/MapLegend.vue";
import LegendDescription from "../../../app/components/map/MapLegendDescription.vue";

const stubs = {
  ...uiStubs,
  CategoryIndicator: true,
  Tag: true,
  MapLegend: true,
};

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

beforeEach(() => {
  vueGlobals();
  vi.stubGlobal("storeToRefs", (store: unknown) => store);
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
