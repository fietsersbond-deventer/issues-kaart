// @vitest-environment jsdom
//
// MapResetExtentControl: de knop voor het overzicht. Vuetify is vervangen door
// stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import type { Component } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import Reset from "../../../app/components/map/MapResetExtentControl.vue";

const stubs = {
  ...uiStubs,
  VIcon: true,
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
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Knop voor het overzicht (ResetExtentControl)", () => {
  it("meldt een klik als reset", async () => {
    const wrapper = mountComponent(Reset);
    await wrapper.get("button").trigger("click");
    expect(wrapper.emitted("reset")).toHaveLength(1);
  });
});
