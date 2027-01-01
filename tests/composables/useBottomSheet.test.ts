// @vitest-environment jsdom
//
// Het uitschuifpaneel op mobiel.
// Mocks: useSelectedIssue en useVDisplay (mobiel).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";
import { vueGlobals } from "../helpers/vue";
import { useBottomSheet } from "../../app/composables/useBottomSheet";

let scope: ReturnType<typeof effectScope>;

beforeEach(() => {
  vueGlobals();
  scope = effectScope();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  scope.stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("useBottomSheet", () => {
  // Dezelfde instellingen als LayoutMobile, in procenten van de schermhoogte.
  const DEFAULT_HEIGHT = 50;
  const MIN_HEIGHT = 20;
  const MAX_HEIGHT = 75;

  const selectedId = ref(1);

  /** Start het paneel op een mobiel scherm met onderwerp 1 gekozen. */
  function useSheet() {
    selectedId.value = 1;
    vi.stubGlobal("storeToRefs", (store: unknown) => store);
    vi.stubGlobal("useSelectedIssue", () => ({ selectedId }));
    vi.stubGlobal("useVDisplay", () => ({ mobile: ref(true) }));
    return scope.run(() =>
      useBottomSheet({
        defaultHeight: DEFAULT_HEIGHT,
        minHeight: MIN_HEIGHT,
        maxHeight: MAX_HEIGHT,
        snapPoints: [40, 75],
      }),
    )!;
  }

  /** De greep; jsdom kent geen pointer capture, dus die is nagebootst. */
  function createHandle() {
    const captured = new Set<number>();
    return {
      setPointerCapture: (id: number) => captured.add(id),
      hasPointerCapture: (id: number) => captured.has(id),
      release: (id: number) => captured.delete(id),
    };
  }

  /** `height`: op welke schermhoogte (in procenten) de aanwijzer staat. */
  function pointer(
    currentTarget: ReturnType<typeof createHandle>,
    height: number,
    options: Partial<PointerEvent> = {},
  ) {
    return {
      currentTarget,
      clientY: window.innerHeight * (1 - height / 100),
      pointerId: 1,
      isPrimary: true,
      button: 0,
      ...options,
    } as unknown as PointerEvent;
  }

  it("begint op de standaardhoogte", () => {
    expect(useSheet().sheetHeight.value).toBe(DEFAULT_HEIGHT);
  });

  it.each([
    { requested: 100, height: MAX_HEIGHT },
    { requested: -1, height: MIN_HEIGHT },
  ])("begrenst hoogte $requested tot $height", ({ requested, height }) => {
    const sheet = useSheet();
    sheet.setHeight(requested);
    expect(sheet.sheetHeight.value).toBe(height);
  });

  it("volgt de aanwijzer tijdens het slepen", () => {
    const sheet = useSheet();
    const handle = createHandle();
    sheet.startDrag(pointer(handle, DEFAULT_HEIGHT));
    sheet.onDrag(pointer(handle, 63));
    expect(sheet.sheetHeight.value).toBeCloseTo(63);
  });

  // De vaste hoogtes zijn 40 en 75; het paneel springt naar de dichtstbijzijnde
  // als die binnen 10 procentpunt ligt.
  it.each([
    { released: 44, result: 40 },
    { released: 70, result: 75 },
    { released: 57, result: 57 },
  ])(
    "staat na loslaten op $released op hoogte $result",
    ({ released, result }) => {
      const sheet = useSheet();
      const handle = createHandle();
      sheet.startDrag(pointer(handle, DEFAULT_HEIGHT));
      sheet.onDrag(pointer(handle, released));
      sheet.endDrag(pointer(handle, released));
      expect(sheet.sheetHeight.value).toBeCloseTo(result);
    },
  );

  it("blijft na een tik met een kleine beweging op dezelfde hoogte", () => {
    const sheet = useSheet();
    const handle = createHandle();
    sheet.startDrag(pointer(handle, DEFAULT_HEIGHT));
    sheet.onDrag(pointer(handle, DEFAULT_HEIGHT + 0.5));
    sheet.endDrag(pointer(handle, DEFAULT_HEIGHT + 0.5));
    expect(sheet.isDragging.value).toBe(false);
    expect(sheet.sheetHeight.value).toBe(DEFAULT_HEIGHT);
  });

  it("negeert bewegingen na het loslaten", () => {
    const sheet = useSheet();
    const handle = createHandle();
    sheet.startDrag(pointer(handle, DEFAULT_HEIGHT));
    handle.release(1);
    sheet.onDrag(pointer(handle, 70));
    expect(sheet.sheetHeight.value).toBe(DEFAULT_HEIGHT);
  });

  it("sleept niet met de rechtermuisknop", () => {
    const sheet = useSheet();
    const handle = createHandle();
    sheet.startDrag(pointer(handle, DEFAULT_HEIGHT, { button: 2 }));
    sheet.onDrag(pointer(handle, 70));
    expect(sheet.sheetHeight.value).toBe(DEFAULT_HEIGHT);
  });

  it("negeert een tweede vinger, ook als die loslaat", () => {
    const sheet = useSheet();
    const handle = createHandle();
    const second = { pointerId: 2, isPrimary: false };
    sheet.startDrag(pointer(handle, DEFAULT_HEIGHT));
    sheet.onDrag(pointer(handle, 70));
    // Browsers houden een vinger vanzelf vast, ook zonder setPointerCapture.
    handle.setPointerCapture(second.pointerId);
    sheet.startDrag(pointer(handle, 70, second));
    sheet.onDrag(pointer(handle, 30, second));
    sheet.endDrag(pointer(handle, 30, second));
    expect(sheet.sheetHeight.value).toBeCloseTo(70);
  });

  it("scrolt de inhoud naar boven als een ander onderwerp gekozen wordt", async () => {
    const sheet = useSheet();
    const content = document.createElement("div");
    content.scrollTo = vi.fn();
    sheet.sheetContentRef.value = content;
    selectedId.value = 2;
    await nextTick();
    await nextTick();
    expect(content.scrollTo).toHaveBeenCalledWith({
      top: 0,
      behavior: "smooth",
    });
  });
});
