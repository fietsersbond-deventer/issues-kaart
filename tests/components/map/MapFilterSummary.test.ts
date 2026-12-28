// @vitest-environment jsdom
//
// MapFilterSummary: hoeveel plekken er na filteren op de kaart staan. Vuetify is
// vervangen door stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { ref, type Component } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import Summary from "../../../app/components/map/MapFilterSummary.vue";

const stubs = {
  ...uiStubs,
  VIcon: true,
  VTooltip: Slot,
  VFadeTransition: Slot,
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

describe("Filteroverzicht op de kaart (MapFilterSummary)", () => {
  // Er is een tagfilter actief en er is na filteren één onderwerp over.
  const resetFilters = vi.fn();
  let wrapper: VueWrapper;

  beforeEach(() => {
    resetFilters.mockClear();
    vi.stubGlobal("useResetFilters", () => resetFilters);
    vi.stubGlobal("useCategoryFilters", () => ({
      isShowingAllCategories: ref(false),
    }));
    vi.stubGlobal("useTagFilters", () => ({ selectedTags: ref(["bike"]) }));
    vi.stubGlobal("useSelectedIssues", () => ({ selectedIssues: ref([{}]) }));
    wrapper = mountComponent(Summary);
  });

  it("toont hoeveel plekken er na filteren op de kaart staan", () => {
    expect(wrapper.text()).toContain("1 plek op de kaart");
  });

  it("wist alle filters met een klik", async () => {
    await wrapper.get("button").trigger("click");
    expect(resetFilters).toHaveBeenCalled();
  });
});
