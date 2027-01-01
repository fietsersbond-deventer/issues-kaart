// @vitest-environment jsdom
//
// Tekent een icoon in een gekleurde cirkel als PNG.
// Mocks: loadIcon (een icoon van 32 bij 16), Image, en een canvas dat de getekende
// cirkels onthoudt.
// De klok is gemockt, zodat de test bepaalt wanneer wachttijden voorbij zijn.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { vueGlobals } from "../helpers/vue";
import {
  createFallbackIconDataUrl,
  createIconCanvasDataUrl,
} from "../../app/utils/iconCanvas";

const loadIcon = vi.hoisted(() => vi.fn());

vi.mock("@iconify/vue", () => ({ loadIcon }));

beforeEach(() => {
  vueGlobals();
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("iconCanvas", () => {
  const PNG_DATA_URL = "data:image/png;base64,test";
  const CATEGORY_COLOR = "#123456";

  let drawImage: ReturnType<typeof vi.fn>;
  /** De cirkels die op de canvas zijn gevuld, in volgorde. */
  let filledCircles: { fill: string; radius: number }[];

  /** Een canvas die getekende cirkels onthoudt en een vaste PNG teruggeeft. */
  function fakeCanvas() {
    drawImage = vi.fn();
    filledCircles = [];
    let radius = 0;
    const context = {
      fillStyle: "",
      scale: vi.fn(),
      beginPath: vi.fn(),
      arc: (_x: number, _y: number, r: number) => {
        radius = r;
      },
      fill() {
        filledCircles.push({ fill: context.fillStyle, radius });
      },
      drawImage,
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
      PNG_DATA_URL,
    );
  }

  /** Een Image die direct laadt (of direct faalt) zodra src gezet wordt. */
  function fakeImage({ fails = false } = {}) {
    vi.stubGlobal(
      "Image",
      class {
        onload?: () => void;
        onerror?: () => void;
        set src(_value: string) {
          if (fails) this.onerror?.();
          else this.onload?.();
        }
      },
    );
  }

  beforeEach(() => {
    vi.stubGlobal("getContrastColor", () => "white");
    loadIcon.mockReset();
    loadIcon.mockResolvedValue({
      width: 32,
      height: 16,
      body: '<path d="" />',
    });
    fakeCanvas();
    fakeImage();
  });

  it("geeft het getekende icoon als PNG-data-URL", async () => {
    expect(await createIconCanvasDataUrl("mdi-bike", CATEGORY_COLOR)).toBe(
      PNG_DATA_URL,
    );
  });

  it("laadt een MDI-icoon bij Iconify als mdi:<naam>", async () => {
    await createIconCanvasDataUrl("mdi-bike", CATEGORY_COLOR);
    expect(loadIcon).toHaveBeenCalledWith("mdi:bike");
  });

  it("tekent een witte rand met daarbinnen een schijf in de categoriekleur", async () => {
    await createIconCanvasDataUrl("mdi-bike", CATEGORY_COLOR);
    // De canvas is 32 bij 32 (middelpunt 16); rand 1 px, schijf 2 px van de rand.
    expect(filledCircles).toEqual([
      { fill: "white", radius: 15 },
      { fill: CATEGORY_COLOR, radius: 14 },
    ]);
  });

  it("tekent het icoon gecentreerd met behoud van verhouding", async () => {
    await createIconCanvasDataUrl("mdi-bike", CATEGORY_COLOR);
    // Het icoon van 32×16 wordt maximaal 18 px: 18×9. Gecentreerd op een
    // canvas van 32: x = (32 − 18) / 2 = 7 en y = (32 − 9) / 2 = 11.5.
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 7, 11.5, 18, 9);
  });

  it("tekent als reserve alleen de cirkel, zonder icoon", () => {
    expect(createFallbackIconDataUrl(CATEGORY_COLOR)).toBe(PNG_DATA_URL);
    expect(filledCircles.map((circle) => circle.fill)).toEqual([
      "white",
      CATEGORY_COLOR,
    ]);
    expect(drawImage).not.toHaveBeenCalled();
  });

  it("meldt een fout als het icoon niet getekend kan worden", async () => {
    fakeImage({ fails: true });
    await expect(
      createIconCanvasDataUrl("tabler:bike", CATEGORY_COLOR),
    ).rejects.toThrow("Could not render");
  });
});
