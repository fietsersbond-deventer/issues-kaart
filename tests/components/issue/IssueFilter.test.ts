// @vitest-environment jsdom
//
// IssueFilter: de filterdialoog. Vuetify is vervangen door stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, ref, type Component } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import IssueFilter from "../../../app/components/issue/IssueFilter.vue";

const stubs = {
  ...uiStubs,
  Tag: true,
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

describe("Filterdialoog (IssueFilter)", () => {
  // De URL filtert op ?tag=bike. Over alle onderwerpen komen de tags "safe",
  // "bike" en "night" voor; na filteren is er één onderwerp over, met de tags
  // "safe" en "bike". De onderwerpen zijn nog niet allemaal geladen.
  const resetFilters = vi.fn();
  const load = vi.fn();
  let wrapper: VueWrapper;

  const TagStub = defineComponent({
    name: "IssueTag",
    props: ["tag", "disabled"],
    template: "<span />",
  });

  /** Elke tag in de dialoog, met of hij uitgeschakeld is. */
  function tagStates() {
    return wrapper.findAllComponents(TagStub).map((tag) => ({
      tag: tag.props("tag").tag,
      disabled: tag.props("disabled"),
    }));
  }

  const showAllButton = () =>
    wrapper.findAll("button").find((button) => button.text() === "Toon alles")!;

  beforeEach(() => {
    resetFilters.mockClear();
    load.mockClear();
    vi.stubGlobal("useResetFilters", () => resetFilters);
    vi.stubGlobal("useRoute", () => ({ query: { tag: "bike" } }));
    vi.stubGlobal("useIssues", () => ({
      isLoaded: false,
      load,
      issues: ref([{ tags: ["safe", "bike"] }, { tags: ["night"] }]),
    }));
    vi.stubGlobal("useCategoryFilters", () => ({
      usedCategories: ref([{ id: 1, name: "Routes" }]),
    }));
    vi.stubGlobal("useTagFilters", () => ({
      hasTag: (tag: string) => tag === "bike",
      selectedTags: ["bike"],
    }));
    vi.stubGlobal("useSelectedIssues", () => ({
      selectedIssues: ref([{ tags: ["safe", "bike"] }]),
    }));
    vi.stubGlobal("useTagsApi", () => ({
      getTag: (tag: string) => ({ tag, label: tag }),
    }));
    wrapper = mountComponent(IssueFilter, {
      global: {
        stubs: { ...stubs, VBadge: Slot, CategoryChip: true, Tag: TagStub },
        directives: { tooltip: () => {} },
      },
    });
  });

  it("laadt alle onderwerpen als die nog niet geladen zijn", () => {
    expect(load).toHaveBeenCalled();
  });

  it("toont een chip per gebruikte categorie", () => {
    expect(wrapper.findAll("category-chip-stub")).toHaveLength(1);
  });

  it("toont alle tags op alfabetische volgorde", () => {
    expect(tagStates().map(({ tag }) => tag)).toEqual([
      "bike",
      "night",
      "safe",
    ]);
  });

  it("schakelt alleen tags zonder resultaten uit", () => {
    expect(tagStates()).toEqual([
      { tag: "bike", disabled: false },
      { tag: "night", disabled: true },
      { tag: "safe", disabled: false },
    ]);
  });

  it("maakt 'Toon alles' bruikbaar als de URL een filter bevat", () => {
    expect(showAllButton().attributes("disabled")).toBeUndefined();
  });

  it("wist met 'Toon alles' alle filters", async () => {
    await showAllButton().trigger("click");
    expect(resetFilters).toHaveBeenCalled();
  });
});
