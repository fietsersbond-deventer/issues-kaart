// @vitest-environment jsdom
//
// De kaartindeling op mobiel.
// Opzet: helpers/appShell.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { ref } from "vue";
import Mobile from "../../../app/components/layout/LayoutMobile.vue";
import { setupAppShell, stubs, mapMenuOpen } from "../../helpers/appShell";

setupAppShell();

let wrapper: VueWrapper;

describe("kaartindeling op mobiel", () => {
  const sheetHeight = ref(50);
  const isDragging = ref(false);
  const setHeight = vi.fn((height: number) => {
    sheetHeight.value = height;
  });

  beforeEach(() => {
    sheetHeight.value = 50;
    isDragging.value = false;
    setHeight.mockClear();
    vi.stubGlobal("useBottomSheet", () => ({
      sheetHeight,
      setHeight,
      sheetContentRef: ref(null),
      isDragging,
      startDrag: vi.fn(),
      onDrag: vi.fn(),
      endDrag: vi.fn(),
    }));
    wrapper = mount(Mobile, { global: { stubs } });
  });

  async function pressOnHandle(key: string) {
    await wrapper.get(".drag-handle").trigger("keydown", { key });
  }

  it("maakt het onderpaneel zo hoog als de bottom sheet aangeeft, plus de greep", () => {
    expect(wrapper.get(".bottom-sheet").attributes("style")).toContain(
      "height: calc(50% + 8px)",
    );
  });

  it("klapt het onderpaneel uit tot 75% met Enter", async () => {
    await pressOnHandle("Enter");

    expect(sheetHeight.value).toBe(75);
  });

  it("klapt een uitgeklapt onderpaneel in tot 40% met de spatiebalk", async () => {
    sheetHeight.value = 75;

    await pressOnHandle(" ");

    expect(sheetHeight.value).toBe(40);
  });

  it("klapt het onderpaneel uit met een tik op de greep", async () => {
    await wrapper.get(".drag-handle").trigger("click");

    expect(sheetHeight.value).toBe(75);
  });

  it("negeert de klik die na het slepen volgt", async () => {
    isDragging.value = true;

    await wrapper.get(".drag-handle").trigger("click");

    expect(sheetHeight.value).toBe(50);
  });

  it("opent het menu met kaartlagen en legenda", async () => {
    await wrapper
      .get('button[aria-label="Kaartlagen en legenda openen"]')
      .trigger("click");

    expect(mapMenuOpen.value).toBe(true);
  });
});
