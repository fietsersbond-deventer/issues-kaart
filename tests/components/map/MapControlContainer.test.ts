// @vitest-environment jsdom
//
// MapControlContainer: zet zijn inhoud als OpenLayers-control op de kaart.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import type { Component } from "vue";
import type { Control } from "ol/control";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import ControlContainer from "../../../app/components/map/MapControlContainer.vue";

const stubs = uiStubs;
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

describe("Kaartbediening (ControlContainer)", () => {
  // Mock-kaart: houdt de OpenLayers-controls bij die erop staan.
  const controls: Control[] = [];
  const map = {
    addControl: (control: Control) => controls.push(control),
    removeControl: (control: Control) =>
      controls.splice(controls.indexOf(control), 1),
  };

  beforeEach(() => {
    controls.length = 0;
  });

  function mountControl() {
    return mountComponent(ControlContainer, {
      props: { position: "top-left" },
      slots: { default: "Inhoud" },
      global: { provide: { map } },
    });
  }

  it("zet zijn inhoud als OpenLayers-control op de kaart", () => {
    mountControl();
    expect(controls.map((control) => control.element.textContent)).toEqual([
      "Inhoud",
    ]);
  });

  it("haalt de control weg als het component verdwijnt", () => {
    mountControl().unmount();
    expect(controls).toEqual([]);
  });
});
