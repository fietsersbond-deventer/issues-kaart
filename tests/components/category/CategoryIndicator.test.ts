// @vitest-environment jsdom
//
// CategoryIndicator: kleur en icoon van een categorie. Vuetify is vervangen door eenvoudige stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enableAutoUnmount, mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import AppIcon from "../../../app/components/AppIcon.vue";
import CategoryIndicator from "../../../app/components/category/CategoryIndicator.vue";
import { getContrastColor } from "../../../app/utils/getContrastColor";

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
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

describe("CategoryIndicator", () => {
  function mountIndicator(icon?: string) {
    wrapper = mount(CategoryIndicator, {
      props: { category: { ...category, icon }, size: 20 },
      global: { stubs, mocks: { getContrastColor } },
    });
  }

  it("toont een gekleurde rechthoek voor een categorie zonder icoon", () => {
    mountIndicator();

    expect(exists(".color-rectangle")).toBe(true);
  });

  it("toont het icoon van een categorie met icoon", () => {
    mountIndicator("mdi-bike");

    expect(wrapper.findComponent(AppIcon).props("icon")).toBe("mdi-bike");
  });
});
