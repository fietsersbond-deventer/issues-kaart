// @vitest-environment jsdom
//
// CategoryChip: toont en filtert op een categorie. Vuetify is vervangen door eenvoudige stubs;
// de filters zijn gemockt.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { defineComponent, ref } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import AppIcon from "../../../app/components/AppIcon.vue";
import CategoryChip from "../../../app/components/category/CategoryChip.vue";
import Tag from "../../../app/components/tag/Tag.vue";
import { getContrastColor } from "../../../app/utils/getContrastColor";

const Tooltip = defineComponent({
  props: ["text"],
  template:
    '<span :data-tooltip="text"><slot name="activator" :props="{}" /><slot /></span>',
});

const VIconStub = defineComponent({
  props: ["icon", "color", "size"],
  template: '<i :data-icon="icon"><slot /></i>',
});

const IconifyStub = defineComponent({
  props: ["name", "color", "size", "mode"],
  template: '<i :data-iconify="name" :data-mode="mode" />',
});

const stubs = {
  ...uiStubs,
  VChip: Slot,
  VTooltip: Tooltip,
  VIcon: VIconStub,
  Icon: IconifyStub,
  AppIcon,
};

const category = {
  id: 1,
  name: "Routes",
  description: "Safe routes",
  color: "#123456",
  created_at: "2026-01-01",
};

let wrapper: VueWrapper;

enableAutoUnmount(afterEach);

beforeEach(() => {
  vueGlobals();
  vi.stubGlobal("getContrastColor", getContrastColor);
  vi.stubGlobal("storeToRefs", (value: unknown) => value);
  vi.stubGlobal("useCategoryFilters", () => ({
    isShowingAllCategories: ref(true),
    isCategoryVisible: () => true,
    toggleCategoryVisibility: vi.fn(),
  }));
  vi.stubGlobal("useTagFilters", () => ({
    hasTag: () => false,
    toggleTag: vi.fn(),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("categorie- en tagchips", () => {
  // De chips staan in een link, zoals in de lijst met onderwerpen. De filters
  // zijn gemockt: categorie 1 is zichtbaar, en een tag is gekozen als hij in
  // selectedTags staat.
  const showingAllCategories = ref(true);
  const selectedTags = ref<string[]>([]);
  const toggleCategoryVisibility = vi.fn();
  const toggleTag = vi.fn();
  const parentClick = vi.fn();
  const bikeTag = {
    tag: "bike",
    label: null,
    description: "Cycling",
    icon: null,
  };

  const ChipsInLink = defineComponent({
    components: { CategoryChip, Tag },
    props: ["category", "tag", "filterable"],
    setup: () => ({ parentClick }),
    template:
      '<a @click="parentClick"><CategoryChip :category="category" /><Tag :tag="tag" :filterable="filterable" /></a>',
  });

  beforeEach(() => {
    showingAllCategories.value = true;
    selectedTags.value = [];
    toggleCategoryVisibility.mockClear();
    toggleTag.mockClear();
    parentClick.mockClear();
    vi.stubGlobal("useCategoryFilters", () => ({
      isShowingAllCategories: showingAllCategories,
      isCategoryVisible: (id: number) => id === 1,
      toggleCategoryVisibility,
    }));
    vi.stubGlobal("useTagFilters", () => ({
      hasTag: (tag: string) => selectedTags.value.includes(tag),
      toggleTag,
    }));
  });

  function mountChips(props: { tag?: object; filterable?: boolean } = {}) {
    wrapper = mount(ChipsInLink, {
      props: { category, tag: bikeTag, ...props },
      global: { stubs, mocks: { getContrastColor } },
    });
  }

  function categoryChip() {
    return wrapper.findComponent(CategoryChip);
  }

  /** Filtert op categorie 1 en tag "bike". */
  async function selectBoth() {
    showingAllCategories.value = false;
    selectedTags.value = ["bike"];
    await flushPromises();
  }

  describe("categoriechip", () => {
    it("toont de naam van de categorie", () => {
      mountChips();

      expect(categoryChip().text()).toContain("Routes");
    });

    it("toont de beschrijving als tooltip", () => {
      mountChips();

      expect(categoryChip().text()).toContain("Safe routes");
    });

    it("toont geen vinkje zolang alle categorieën zichtbaar zijn", () => {
      mountChips();

      expect(categoryChip().find('[data-icon="mdi-check"]').exists()).toBe(
        false,
      );
    });

    it("toont een vinkje als de categorie gekozen is", async () => {
      mountChips();
      await selectBoth();

      expect(categoryChip().find('[data-icon="mdi-check"]').exists()).toBe(
        true,
      );
    });

    it("meldt aan hulpsoftware dat de categorie gekozen is", async () => {
      mountChips();
      await selectBoth();

      expect(categoryChip().attributes("aria-pressed")).toBe("true");
    });

    it("zet de categorie aan of uit in het filter", async () => {
      mountChips();

      await categoryChip().trigger("click");

      expect(toggleCategoryVisibility).toHaveBeenCalledWith(category.id);
    });

    it("geeft de klik niet door aan de omringende link", async () => {
      mountChips();

      await categoryChip().trigger("click");

      expect(parentClick).not.toHaveBeenCalled();
    });
  });
});
