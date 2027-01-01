// @vitest-environment jsdom
//
// Kaartafbeeldingen voor het printen.
import { afterEach, describe, expect, it, vi } from "vitest";
import OlMap from "ol/Map";
import type { NewIssue } from "../../shared/types/Issue";
import {
  exportMapImage,
  renderIssueMapImages,
} from "../../app/utils/renderIssueMapImages";

const CATEGORY_COLOR = "#123456";

/**
 * Een onderwerp in een categorie met kleur #123456. Een categorie kan een
 * icoon hebben (`icon`); de afbeelding daarvan (`iconImage`) wordt pas later
 * gemaakt en kan dus nog ontbreken.
 */
function issue({
  icon,
  iconImage,
  color = CATEGORY_COLOR,
}: { icon?: string; iconImage?: string; color?: string } = {}): NewIssue {
  return {
    title: "Onderwerp",
    description: "",
    tags: [],
    category: {
      id: 1,
      name: "Categorie",
      description: "",
      created_at: "2026-01-01",
      color,
      icon,
      icon_data_url: iconImage,
    },
  };
}

// Mock-versie van de OpenLayers-kaart die meteen klaar is met tekenen. De kaart
// is 320×240 bij pixelratio 2 en heeft één laag met twee canvassen:
// - een gevuld canvas (640px breed, door CSS verkleind tot 0,5, laag 50%
//   doorzichtig);
// - een leeg canvas (0px breed) dat moet worden overgeslagen.
type FakeMap = {
  fit: ReturnType<typeof vi.fn>;
  setTarget: ReturnType<typeof vi.fn>;
  viewport: HTMLElement;
};

const createdMaps = vi.hoisted(() => [] as FakeMap[]);

vi.mock("ol/Map", () => ({
  default: class {
    fit = vi.fn();
    setTarget = vi.fn();
    viewport = document.createElement("div");
    private onRenderComplete?: () => void;
    constructor() {
      const layer = document.createElement("div");
      layer.className = "ol-layer";
      layer.style.opacity = "0.5";
      const filled = document.createElement("canvas");
      filled.width = 640;
      filled.style.transform = "matrix(0.5, 0, 0, 0.5, 0, 0)";
      const empty = document.createElement("canvas");
      empty.width = 0;
      layer.append(filled, empty);
      this.viewport.append(layer);
      createdMaps.push(this as unknown as FakeMap);
    }
    getView() {
      return { fit: this.fit };
    }
    getSize() {
      return [320, 240];
    }
    getPixelRatio() {
      return 2;
    }
    getViewport() {
      return this.viewport;
    }
    once(_event: "rendercomplete", listener: () => void) {
      this.onRenderComplete = listener;
    }
    render() {
      this.onRenderComplete?.();
    }
  },
}));

describe("renderIssueMapImages", () => {
  const MAP_IMAGE = "data:image/png;base64,map";

  /** Vervangt de 2D-tekencontext van alle canvassen door een mock. */
  function fakeCanvasContext(toDataURL: () => string = () => MAP_IMAGE) {
    const context = {
      globalAlpha: 1,
      setTransform: vi.fn(),
      drawImage: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(
      toDataURL,
    );
    return context;
  }

  function printIssue(id: number) {
    return {
      ...issue(),
      id,
      slug: `issue-${id}`,
      category_id: 1,
      imageUrl: null,
      geometry: { type: "Point" as const, coordinates: [6.16, 52.25] },
    };
  }

  afterEach(() => {
    vi.restoreAllMocks();
    createdMaps.length = 0;
  });

  it("levert per onderwerp een afbeelding op", async () => {
    fakeCanvasContext();
    const onImage = vi.fn();
    await renderIssueMapImages([printIssue(1), printIssue(2)], { onImage });
    expect(onImage.mock.calls).toEqual([
      [1, MAP_IMAGE],
      [2, MAP_IMAGE],
    ]);
  });

  it("gebruikt één kaart voor alle onderwerpen", async () => {
    fakeCanvasContext();
    await renderIssueMapImages([printIssue(1), printIssue(2)], {
      onImage: vi.fn(),
    });
    expect(createdMaps).toHaveLength(1);
    expect(createdMaps[0]!.fit).toHaveBeenCalledTimes(2);
  });

  it("zoomt op elk onderwerp, maar niet verder dan zoom 16", async () => {
    fakeCanvasContext();
    await renderIssueMapImages([printIssue(1)], { onImage: vi.fn() });
    const [, options] = createdMaps[0]!.fit.mock.calls[0]!;
    expect(options).toMatchObject({ maxZoom: 16 });
  });

  it("ruimt de kaart en het verborgen element op na afloop", async () => {
    fakeCanvasContext();
    await renderIssueMapImages([printIssue(1)], { onImage: vi.fn() });
    expect(createdMaps[0]!.setTarget).toHaveBeenCalledWith(undefined);
    expect(document.body.children).toHaveLength(0);
  });

  it("tekent alleen gevulde canvassen, met de doorzichtigheid van hun laag", async () => {
    const context = fakeCanvasContext();
    await renderIssueMapImages([printIssue(1)], { onImage: vi.fn() });
    expect(context.drawImage).toHaveBeenCalledOnce();
    expect(context.globalAlpha).toBe(0.5);
  });

  it("maakt de CSS-verkleining ongedaan met de pixelratio", async () => {
    // CSS-schaal 0,5 × pixelratio 2 = schaal 1.
    const context = fakeCanvasContext();
    await renderIssueMapImages([printIssue(1)], { onImage: vi.fn() });
    expect(context.setTransform).toHaveBeenNthCalledWith(1, 1, 0, 0, 1, 0, 0);
  });

  it("slaat een onderwerp over als de kaart niet te exporteren is", async () => {
    // Dat gebeurt als een kaarttegel zonder CORS-headers is geladen.
    vi.spyOn(console, "error").mockImplementation(() => {});
    fakeCanvasContext(() => {
      throw new DOMException("Tainted canvas", "SecurityError");
    });
    const onImage = vi.fn();

    await renderIssueMapImages([printIssue(1)], { onImage });

    expect(onImage).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });
});

describe("exportMapImage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    createdMaps.length = 0;
  });

  it("geeft niets terug als de browser geen 2D-tekencontext heeft", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect(exportMapImage(new OlMap())).toBeNull();
  });

  it("geeft niets terug als de kaart geen lagen heeft", () => {
    const map = new OlMap();
    createdMaps[0]!.viewport.innerHTML = "";
    expect(exportMapImage(map)).toBeNull();
  });
});
