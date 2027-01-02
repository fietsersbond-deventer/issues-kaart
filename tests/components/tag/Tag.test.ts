// @vitest-environment jsdom
//
// Tag: toont en filtert op een tag. Vuetify is vervangen door eenvoudige stubs; de
// filters zijn gemockt.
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
import TagLock from "../../../app/components/tag/TagLock.vue";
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
  TagLock,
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

  function tagChip() {
    return wrapper.findComponent(Tag);
  }

  /** Filtert op categorie 1 en tag "bike". */
  async function selectBoth() {
    showingAllCategories.value = false;
    selectedTags.value = ["bike"];
    await flushPromises();
  }

  describe("tagchip", () => {
    it("toont de tag zelf als er geen label is", () => {
      mountChips();

      expect(tagChip().text()).toContain("bike");
    });

    it("toont het standaardicoon als de tag geen eigen icoon heeft", () => {
      mountChips();

      expect(tagChip().findComponent(AppIcon).props("icon")).toBe(
        "mdi-tag-outline",
      );
    });

    it("toont het label in plaats van de tag", () => {
      mountChips({
        tag: { ...bikeTag, label: "Bicycle", description: null },
      });

      expect(tagChip().text()).toBe("Bicycle");
    });

    it("toont het eigen icoon van de tag", () => {
      mountChips({ tag: { ...bikeTag, icon: "mdi-bike" } });

      expect(tagChip().findComponent(AppIcon).props("icon")).toBe("mdi-bike");
    });

    it("toont alleen bij een interne tag een slotje", async () => {
      mountChips();
      expect(tagChip().findComponent(TagLock).exists()).toBe(false);

      await wrapper.setProps({ tag: { ...bikeTag, internal: true } });

      expect(tagChip().findComponent(TagLock).exists()).toBe(true);
    });

    it("toont een vinkje als de tag gekozen is", async () => {
      mountChips();
      await selectBoth();

      expect(tagChip().find('[data-icon="mdi-check"]').exists()).toBe(true);
    });

    it("zet de tag aan of uit in het filter", async () => {
      mountChips();

      await tagChip().trigger("click");

      expect(toggleTag).toHaveBeenCalledWith("bike");
    });

    it("geeft de klik niet door aan de omringende link", async () => {
      mountChips();

      await tagChip().trigger("click");

      expect(parentClick).not.toHaveBeenCalled();
    });

    // In een formulier betekent een klik op een tag iets anders.
    describe("zonder filterfunctie", () => {
      beforeEach(async () => {
        mountChips({ filterable: false });
        await selectBoth();
      });

      it("verandert het filter niet bij een klik", async () => {
        await tagChip().trigger("click");

        expect(toggleTag).not.toHaveBeenCalled();
      });

      it("doet zich niet voor als knop", () => {
        expect(tagChip().attributes("aria-pressed")).toBeUndefined();
      });

      it("toont geen vinkje, ook niet als de tag gekozen is", () => {
        expect(tagChip().find('[data-icon="mdi-check"]').exists()).toBe(false);
      });
    });
  });
});
