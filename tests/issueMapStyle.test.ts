// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Feature } from "ol";
import OlMap from "ol/Map";
import { Point, LineString, Polygon } from "ol/geom";
import type { Circle, Icon, Style } from "ol/style";
import type { NewIssue } from "../shared/types/Issue";
import {
  getClusterMapStyle,
  getIssueMapStyle,
} from "../app/utils/issueMapStyle";
import {
  exportMapImage,
  renderIssueMapImages,
} from "../app/utils/renderIssueMapImages";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const point = new Feature(new Point([0, 0]));
const line = new Feature(
  new LineString([
    [0, 0],
    [1, 1],
  ]),
);
const polygon = new Feature(
  new Polygon([
    [
      [0, 0],
      [1, 0],
      [0, 0],
    ],
  ]),
);

const CATEGORY_COLOR = "#123456";
const ICON_IMAGE = "data:image/png;base64,aGVsbG8=";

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
const withIconImage = () => issue({ icon: "mdi-bike", iconImage: ICON_IMAGE });
const withIconWithoutImage = () => issue({ icon: "mdi-bike" });
/** Een nieuw onderwerp waarvoor nog geen categorie is gekozen. */
const withoutCategory: NewIssue = { title: "Nieuw", description: "", tags: [] };

/** getIssueMapStyle geeft één stijl of een lijst; hier altijd een lijst. */
function stylesFor(
  feature: Feature,
  item: NewIssue | undefined,
  { selected = false, zoom = 14 } = {},
): Style[] {
  const result = getIssueMapStyle(feature, item, selected, zoom);
  if (!result) return [];
  return Array.isArray(result) ? result : [result];
}
const circleOf = (style: Style) => style.getImage() as Circle;
const iconOf = (style: Style) => style.getImage() as Icon;

// ---------------------------------------------------------------------------
// Clusters
// ---------------------------------------------------------------------------

describe("getClusterMapStyle", () => {
  it("tekent een cirkel in de categoriekleur met een witte rand", () => {
    const circle = circleOf(getClusterMapStyle(12, CATEGORY_COLOR));
    expect(circle.getFill()!.getColor()).toBe(CATEGORY_COLOR);
    expect(circle.getStroke()!.getColor()).toBe("white");
  });

  it("toont het aantal onderwerpen in de cirkel", () => {
    expect(getClusterMapStyle(12, CATEGORY_COLOR).getText()!.getText()).toBe(
      "12",
    );
  });

  it("schrijft het aantal wit op een donkere kleur", () => {
    const text = getClusterMapStyle(12, "#123456").getText()!;
    expect(text.getFill()!.getColor()).toBe("#ffffff");
  });

  it("schrijft het aantal zwart op een lichte kleur", () => {
    const text = getClusterMapStyle(12, "#ffffff").getText()!;
    expect(text.getFill()!.getColor()).toBe("#000000");
  });
});

// ---------------------------------------------------------------------------
// Losse onderwerpen
// ---------------------------------------------------------------------------

describe("getIssueMapStyle", () => {
  // Geselecteerde onderwerpen krijgen zIndex 1000 en liggen dus altijd
  // boven niet-geselecteerde onderwerpen (zIndex 1).

  it("geeft geen stijl als er geen onderwerp is", () => {
    expect(getIssueMapStyle(point, undefined, false, 14)).toBeUndefined();
  });

  it("past het onderwerp niet aan", () => {
    const item = withIconImage();
    const before = structuredClone(item);
    stylesFor(point, item, { selected: true });
    expect(item).toEqual(before);
  });

  describe("punt zonder icoon", () => {
    it("is een cirkel van 8px in de categoriekleur met een witte rand", () => {
      const [style] = stylesFor(point, issue());
      const circle = circleOf(style!);
      expect(circle.getRadius()).toBe(8);
      expect(circle.getFill()!.getColor()).toBe(CATEGORY_COLOR);
      expect(circle.getStroke()!.getColor()).toBe("white");
      expect(circle.getStroke()!.getWidth()).toBe(2);
      expect(style!.getZIndex()).toBe(1);
    });

    it("krijgt een zwarte rand en ligt bovenop als het geselecteerd is", () => {
      const [style] = stylesFor(point, issue(), { selected: true });
      expect(circleOf(style!).getStroke()!.getColor()).toBe("black");
      expect(style!.getZIndex()).toBe(1000);
    });

    it("is ook een cirkel van 8px zonder categorie", () => {
      const [style] = stylesFor(point, withoutCategory);
      expect(circleOf(style!).getRadius()).toBe(8);
    });
  });

  describe("punt met icoonafbeelding", () => {
    // Tussen zoom 10 en 18 groeit het icoon van schaal 0,2 naar 0,7.
    it.each([
      { zoom: 8, scale: 0.2 }, // uitgezoomd: nooit kleiner dan 0,2
      { zoom: 10, scale: 0.2 },
      { zoom: 14, scale: 0.45 }, // halverwege
      { zoom: 18, scale: 0.7 },
      { zoom: 20, scale: 0.7 }, // ingezoomd: nooit groter dan 0,7
    ])("toont het icoon bij zoom $zoom op schaal $scale", ({ zoom, scale }) => {
      const styles = stylesFor(point, withIconImage(), { zoom });
      expect(styles).toHaveLength(1);
      expect(iconOf(styles[0]!).getSrc()).toBe(ICON_IMAGE);
      expect(iconOf(styles[0]!).getScale()).toBeCloseTo(scale);
    });

    // Het icoon is 64px breed. De selectierand ligt 1px buiten het icoon:
    // straal = 64 × schaal / 2 + 1.
    it.each([
      { zoom: 10, borderRadius: 7.4 }, // 64 × 0,2 / 2 + 1
      { zoom: 14, borderRadius: 15.4 }, // 64 × 0,45 / 2 + 1
      { zoom: 18, borderRadius: 23.4 }, // 64 × 0,7 / 2 + 1
    ])(
      "krijgt bij selectie op zoom $zoom een zwarte rand met straal $borderRadius",
      ({ zoom, borderRadius }) => {
        const [, border] = stylesFor(point, withIconImage(), {
          selected: true,
          zoom,
        });
        const circle = circleOf(border!);
        expect(circle.getRadius()).toBeCloseTo(borderRadius);
        expect(circle.getStroke()!.getColor()).toBe("black");
        expect(circle.getStroke()!.getWidth()).toBe(3);
        expect(circle.getFill()!.getColor()).toBe("transparent");
      },
    );

    it("legt de selectierand boven het icoon", () => {
      const [icon, border] = stylesFor(point, withIconImage(), {
        selected: true,
      });
      expect(icon!.getZIndex()).toBe(1000);
      expect(border!.getZIndex()).toBe(1001);
    });
  });

  describe("punt met icoon waarvan de afbeelding nog ontbreekt", () => {
    // Dan wordt een cirkel getekend die tussen zoom 10 en 18 groeit van 3px
    // naar 7px. De witte rand is straal / 6, maar minimaal 1px.
    it.each([
      { zoom: 8, radius: 3, strokeWidth: 1 }, // uitgezoomd: nooit kleiner
      { zoom: 10, radius: 3, strokeWidth: 1 },
      { zoom: 14, radius: 5, strokeWidth: 1 },
      { zoom: 18, radius: 7, strokeWidth: 7 / 6 },
      { zoom: 20, radius: 7, strokeWidth: 7 / 6 }, // ingezoomd: nooit groter
    ])(
      "is bij zoom $zoom een cirkel van $radius px",
      ({ zoom, radius, strokeWidth }) => {
        const styles = stylesFor(point, withIconWithoutImage(), { zoom });
        expect(styles).toHaveLength(1);
        const circle = circleOf(styles[0]!);
        expect(circle.getRadius()).toBe(radius);
        expect(circle.getFill()!.getColor()).toBe(CATEGORY_COLOR);
        expect(circle.getStroke()!.getColor()).toBe("white");
        expect(circle.getStroke()!.getWidth()).toBeCloseTo(strokeWidth);
      },
    );

    // De selectierand ligt 3px buiten de cirkel. Anders dan de cirkel zelf
    // blijft de rand ook buiten zoom 10–18 meegroeien en krimpen.
    it.each([
      { zoom: 8, borderRadius: 5 },
      { zoom: 10, borderRadius: 6 },
      { zoom: 14, borderRadius: 8 },
      { zoom: 18, borderRadius: 10 },
      { zoom: 20, borderRadius: 11 },
    ])(
      "krijgt bij selectie op zoom $zoom een rand met straal $borderRadius",
      ({ zoom, borderRadius }) => {
        const [circle, border] = stylesFor(point, withIconWithoutImage(), {
          selected: true,
          zoom,
        });
        expect(circle!.getZIndex()).toBe(1000);
        expect(border!.getZIndex()).toBe(1001);
        expect(circleOf(border!).getRadius()).toBe(borderRadius);
      },
    );

    it("is blauw als de categorie geen kleur heeft", () => {
      const [style] = stylesFor(point, issue({ icon: "mdi-bike", color: "" }));
      expect(circleOf(style!).getFill()!.getColor()).toBe("#2196F3");
    });
  });

  describe("lijn", () => {
    it("is een lijn van 3px in de categoriekleur", () => {
      const styles = stylesFor(line, issue());
      expect(styles).toHaveLength(1);
      expect(styles[0]!.getStroke()!.getWidth()).toBe(3);
      expect(styles[0]!.getStroke()!.getColor()).toBe(CATEGORY_COLOR);
      expect(styles[0]!.getZIndex()).toBe(1);
    });

    it("wordt bij selectie 6px breed met een zwarte rand van 1px aan elke kant", () => {
      // Eerst een zwarte lijn van 8px, daarbovenop de gekleurde van 6px.
      const [border, coloredLine] = stylesFor(line, issue(), {
        selected: true,
      });
      expect(border!.getStroke()!.getColor()).toBe("black");
      expect(border!.getStroke()!.getWidth()).toBe(8);
      expect(border!.getZIndex()).toBe(1000);
      expect(coloredLine!.getStroke()!.getColor()).toBe(CATEGORY_COLOR);
      expect(coloredLine!.getStroke()!.getWidth()).toBe(6);
      expect(coloredLine!.getZIndex()).toBe(1001);
    });
  });

  describe("vlak", () => {
    // rgba(18, 52, 86) is #123456; 0.5 maakt de vulling half doorzichtig.
    it("heeft een rand in de categoriekleur en een half doorzichtige vulling", () => {
      const [style] = stylesFor(polygon, issue());
      expect(style!.getStroke()!.getColor()).toBe(CATEGORY_COLOR);
      expect(style!.getStroke()!.getWidth()).toBe(2);
      expect(style!.getFill()!.getColor()).toBe("rgba(18, 52, 86, 0.5)");
      expect(style!.getZIndex()).toBe(1);
    });

    it("krijgt een zwarte rand en ligt bovenop als het geselecteerd is", () => {
      const [style] = stylesFor(polygon, issue(), { selected: true });
      expect(style!.getStroke()!.getColor()).toBe("black");
      expect(style!.getFill()!.getColor()).toBe("rgba(18, 52, 86, 0.5)");
      expect(style!.getZIndex()).toBe(1000);
    });

    it("is half doorzichtig zwart zonder categorie", () => {
      const [style] = stylesFor(polygon, withoutCategory);
      expect(style!.getFill()!.getColor()).toBe("rgba(0, 0, 0, 0.5)");
    });

    it("is half doorzichtig zwart als de categorie geen kleur heeft", () => {
      const [style] = stylesFor(polygon, issue({ color: "" }));
      expect(style!.getFill()!.getColor()).toBe("rgba(0, 0, 0, 0.5)");
    });
  });
});

// ---------------------------------------------------------------------------
// Kaartafbeeldingen voor het printen
// ---------------------------------------------------------------------------

// Nepversie van de OpenLayers-kaart die meteen klaar is met tekenen. De kaart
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

  /** Vervangt de 2D-tekencontext van alle canvassen door een nep. */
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
