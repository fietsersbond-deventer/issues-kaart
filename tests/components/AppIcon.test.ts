// @vitest-environment jsdom
//
// AppIcon: toont een icoon via Vuetify of Iconify. VIcon toont zijn icoon als
// `data-icon`, een Iconify-icoon als `data-iconify`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enableAutoUnmount, mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent } from "vue";
import { vueGlobals } from "../helpers/vue";
import { uiStubs } from "../helpers/ui";
import AppIcon from "../../app/components/AppIcon.vue";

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

let wrapper: VueWrapper;

enableAutoUnmount(afterEach);

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

describe("AppIcon", () => {
  it("toont een naam als mdi-bike als lettertype-icoon", () => {
    wrapper = mount(AppIcon, {
      props: { icon: "mdi-bike" },
      global: { stubs },
    });

    expect(exists('i[data-icon="mdi-bike"]')).toBe(true);
  });

  it("toont een naam met voorvoegsel als Iconify-icoon", () => {
    wrapper = mount(AppIcon, {
      props: { icon: "tabler:bike", color: "red" },
      global: { stubs },
    });

    expect(exists('i[data-iconify="tabler:bike"]')).toBe(true);
  });

  it("tekent met svg elk icoon als SVG, ook een naam als mdi-bike", () => {
    wrapper = mount(AppIcon, {
      props: { icon: "mdi-bike", svg: true },
      global: { stubs },
    });

    expect(exists('i[data-iconify="mdi:bike"][data-mode="svg"]')).toBe(true);
    expect(exists("i[data-icon]")).toBe(false);
  });

  it("tekent met svg een Iconify-icoon als SVG", () => {
    wrapper = mount(AppIcon, {
      props: { icon: "tabler:bike", svg: true },
      global: { stubs },
    });

    expect(exists('i[data-iconify="tabler:bike"][data-mode="svg"]')).toBe(true);
  });
});
