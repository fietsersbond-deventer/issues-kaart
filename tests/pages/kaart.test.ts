// @vitest-environment jsdom
//
// De kaartpagina.
// Opzet: helpers/appShell.
import { beforeEach, describe, expect, it } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { defineComponent, h, Suspense } from "vue";
import MapPage from "../../app/pages/kaart.vue";
import { setupAppShell, stubs, mobile } from "../helpers/appShell";

setupAppShell();

let wrapper: VueWrapper;

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

describe("kaartpagina", () => {
  beforeEach(async () => {
    // kaart.vue heeft een async setup en moet daarom in Suspense staan.
    const Page = defineComponent({
      setup: () => () => h(Suspense, null, { default: () => h(MapPage) }),
    });
    wrapper = mount(Page, { global: { stubs } });
    await flushPromises();
  });

  it("laadt de onderwerpen", () => {
    expect(globalThis.useIssues).toHaveBeenCalledTimes(1);
  });

  it("toont op desktop de desktopindeling", () => {
    expect(exists("layout-desktop-stub")).toBe(true);
  });

  it("wisselt naar de mobiele indeling als het scherm mobiel wordt", async () => {
    mobile.value = true;
    await flushPromises();

    expect(exists("layout-mobile-stub")).toBe(true);
  });
});
