// @vitest-environment jsdom
//
// SizeCalculator meet zijn container. Echt is de component met zijn debounce van
// 100 ms; gemockt zijn ResizeObserver (de test roept de callback zelf aan) en de
// gemeten grootte van elementen (getBoundingClientRect).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { vueGlobals } from "../helpers/vue";
import SizeCalculator from "../../app/components/SizeCalculator.vue";

/** SizeCalculator wacht zo lang na de laatste wijziging voordat hij meet. */
const DEBOUNCE_MS = 100;

let wrapper: VueWrapper;

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("SizeCalculator", () => {
  const observe = vi.fn();
  const disconnect = vi.fn();
  let notifyResize: () => void;

  /** Laat elk element deze afmetingen hebben. */
  function setContainerSize(width: number, height: number) {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
      width,
      height,
    } as DOMRect);
  }

  /** De laatst gemelde afmetingen. */
  function reportedSize() {
    return wrapper.emitted("update:modelValue")?.at(-1)?.[0];
  }

  async function waitForDebounce() {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    observe.mockClear();
    disconnect.mockClear();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          notifyResize = callback;
        }
        observe = observe;
        disconnect = disconnect;
      },
    );
    setContainerSize(200.6, 99.4);
    wrapper = mount(SizeCalculator, {
      props: { modelValue: { width: 0, height: 0 } },
      slots: { default: "Content" },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("meldt pas na de debounce een grootte", async () => {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);

    expect(reportedSize()).toBeUndefined();
  });

  it("meldt na het mounten de afgeronde grootte van de container", async () => {
    await waitForDebounce();

    expect(reportedSize()).toEqual({ width: 201, height: 99 });
  });

  it("meldt de nieuwe grootte als de container van grootte verandert", async () => {
    await waitForDebounce();
    setContainerSize(300.2, 150.8);

    notifyResize();
    await waitForDebounce();

    expect(reportedSize()).toEqual({ width: 300, height: 151 });
  });

  it("observeert de eigen container", () => {
    expect(observe).toHaveBeenCalledExactlyOnceWith(wrapper.element);
  });

  it("stopt met observeren na unmount", () => {
    wrapper.unmount();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
