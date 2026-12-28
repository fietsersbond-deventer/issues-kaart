// @vitest-environment jsdom
//
// MapSidePanel: het zijpaneel naast de kaart. Vuetify is vervangen door stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { ref, type Component } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import SidePanel from "../../../app/components/map/MapSidePanel.vue";

const stubs = {
  ...uiStubs,
  VIcon: true,
  MapLegend: true,
  MapLayerSwitcher: true,
  VNavigationDrawer: Slot,
};

const menuOpen = ref(true);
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
  menuOpen.value = true;
  vi.stubGlobal("useMapMenu", () => ({ open: menuOpen }));
  vi.stubGlobal("useMapLayerPreference", () => ({
    preferredLayer: ref("Licht"),
  }));
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Zijpaneel (SidePanel)", () => {
  it("sluit het paneel met de sluitknop", async () => {
    const wrapper = mountComponent(SidePanel);
    await wrapper.get("button").trigger("click");
    expect(menuOpen.value).toBe(false);
  });
});
