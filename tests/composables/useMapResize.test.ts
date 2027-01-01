// @vitest-environment jsdom
//
// De afmetingen van de kaart bijhouden.
// De composable is echt. De OpenLayers-kaart is gemockt: een object met alleen de
// methodes die de composable aanroept.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, shallowRef } from "vue";
import { vueGlobals, withSetup } from "../helpers/vue";
import { useMapResize } from "../../app/composables/useMapResize";

const wrappers: Array<{ unmount(): void }> = [];

/** Roep een composable aan in de setup van een leeg component. */
function mountComposable<T>(setup: () => T) {
  const mounted = withSetup(setup);
  wrappers.push(mounted.wrapper);
  return mounted;
}

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Kaartafmetingen volgen (useMapResize)", () => {
  // Mock-ResizeObserver: onthoudt het element en de callback, zodat de test
  // zelf een nieuwe afmeting kan melden.
  class FakeResizeObserver {
    static current: FakeResizeObserver;
    observed: Element | null = null;
    disconnected = false;
    constructor(public callback: ResizeObserverCallback) {
      FakeResizeObserver.current = this;
    }
    observe(element: Element) {
      this.observed = element;
    }
    disconnect() {
      this.disconnected = true;
    }
  }

  /** Meld dat de kaart nu `width` × `height` pixels is. */
  function resize(width: number, height: number) {
    FakeResizeObserver.current.callback(
      [{ contentRect: { width, height } }] as ResizeObserverEntry[],
      {} as ResizeObserver,
    );
  }

  const element = document.createElement("div");
  const map = { updateSize: vi.fn() };
  let mounted: ReturnType<
    typeof mountComposable<ReturnType<typeof useMapResize>>
  >;

  beforeEach(async () => {
    map.updateSize.mockClear();
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    mounted = mountComposable(() =>
      useMapResize(shallowRef({ $el: element, map }) as never),
    );
    await nextTick(); // de observer start na het mounten
  });

  it("observeert het element van de kaart", () => {
    expect(FakeResizeObserver.current.observed).toBe(element);
  });

  it("geeft de nieuwe breedte en hoogte door", () => {
    resize(800, 600);
    expect(mounted.value.mapWidth.value).toBe(800);
    expect(mounted.value.mapHeight.value).toBe(600);
  });

  it("laat OpenLayers de kaart opnieuw opmeten", () => {
    resize(800, 600);
    expect(map.updateSize).toHaveBeenCalled();
  });

  it("stopt met observeren als het component verdwijnt", () => {
    mounted.wrapper.unmount();
    expect(FakeResizeObserver.current.disconnected).toBe(true);
  });
});
