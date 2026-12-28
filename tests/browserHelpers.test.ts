// @vitest-environment jsdom
//
// Tests voor kleine hulpfuncties en composables in de browser: Street View in
// een omschrijving, MDI-iconen, zoekfragmenten, formulierregels, typecontroles
// voor onderwerpen, en het uitschuifpaneel op mobiel.
//
// De DOM is jsdom. Nep zijn per onderwerp:
// - fetch voor de MDI-metadata;
// - window.getComputedStyle voor de vraag of een MDI-icoon een teken heeft;
// - useSelectedIssue en useVDisplay voor het uitschuifpaneel (mobiel).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";
import { vueGlobals } from "./helpers/vue";
import { useStreetViewEmbeds } from "../app/composables/useStreetViewEmbeds";
import { useBottomSheet } from "../app/composables/useBottomSheet";
import {
  getAllMdiIcons,
  getIconsByTag,
  getTagOptions,
  searchIcons,
  type MdiIcon,
} from "../app/utils/getAllMdiIcons";
import { requiredRule } from "../app/utils/requiredRule";
import { getMatch, getMatches } from "../app/utils/getMatch";
import { isExistingIssue, isNewIssue } from "../shared/types/Issue";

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

// ---------------------------------------------------------------------------
// Street View in een omschrijving
// ---------------------------------------------------------------------------

describe("useStreetViewEmbeds", () => {
  const EMBED_SRC = "https://www.google.com/maps/embed?pb=test";

  /**
   * Een omschrijving met een opgeslagen Street View-blok (alleen een
   * voorvertoning) en een gewone alinea. Klikken worden, net als in de app,
   * op de hele omschrijving afgehandeld.
   */
  function renderDescription() {
    const description = document.createElement("div");
    description.innerHTML = `<div class="streetview-embed" data-embed-src="${EMBED_SRC}"><img src="data:image/png;base64,YQ=="></div><p>Andere tekst</p>`;
    document.body.append(description);
    const embeds = useStreetViewEmbeds();
    description.addEventListener("click", embeds.handleClick);
    return { description, embeds };
  }

  const click = (element: Element) =>
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));

  it("laadt Street View niet bij een klik op de voorvertoning zonder laadknop", () => {
    const { description } = renderDescription();
    click(description.querySelector("img")!);
    expect(description.querySelector("iframe")).toBeNull();
  });

  it("voegt één laadknop toe, ook als activate vaker draait", () => {
    const { description, embeds } = renderDescription();
    embeds.activate(description);
    embeds.activate(description);
    expect(description.querySelectorAll("button")).toHaveLength(1);
  });

  it("vervangt de voorvertoning door Street View na een klik op de laadknop", () => {
    const { description, embeds } = renderDescription();
    embeds.activate(description);
    description.querySelector("button")!.click();
    const iframe = description.querySelector("iframe")!;
    expect(iframe.src).toBe(EMBED_SRC);
    expect(iframe.title).toBe("Street View");
    expect(description.querySelector("img")).toBeNull();
  });

  it("laadt Street View maar één keer", () => {
    const { description, embeds } = renderDescription();
    embeds.activate(description);
    description.querySelector("button")!.click();
    click(description.querySelector("iframe")!);
    expect(description.querySelectorAll("iframe")).toHaveLength(1);
  });

  it("negeert een klik buiten het Street View-blok", () => {
    const { description, embeds } = renderDescription();
    embeds.activate(description);
    click(description.querySelector("p")!);
    expect(description.querySelector("iframe")).toBeNull();
  });

  it("negeert een klik zonder element als doel", () => {
    const { embeds } = renderDescription();
    expect(() => embeds.handleClick(new MouseEvent("click"))).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// MDI-iconen
// ---------------------------------------------------------------------------

describe("MDI-iconen", () => {
  const bike: MdiIcon = {
    name: "mdi-bike",
    tags: ["transport", "outdoors"],
    category: "bicycle",
    aliases: ["cycle"],
  };
  const tree: MdiIcon = {
    name: "mdi-tree",
    tags: [],
    category: "uncategorized",
    aliases: [],
  };
  const icons = [bike, tree];
  const names = (found: MdiIcon[]) => found.map((icon) => icon.name);

  describe("getAllMdiIcons", () => {
    /** De MDI-metadata zoals die van GitHub komt: namen zonder mdi-. */
    function serveMetadata(metadata: unknown[]) {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({ json: async () => metadata }),
      );
    }

    it("zet mdi- voor de naam", async () => {
      serveMetadata([
        {
          name: "bike",
          tags: ["transport", "outdoors"],
          category: "bicycle",
          aliases: ["cycle"],
        },
      ]);
      expect(await getAllMdiIcons()).toEqual([bike]);
    });

    it("vult ontbrekende tags, categorie en aliassen aan", async () => {
      serveMetadata([{ name: "tree" }]);
      expect(await getAllMdiIcons()).toEqual([tree]);
    });

    it("geeft een lege lijst als de metadata niet geladen kan worden", async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
      expect(await getAllMdiIcons()).toEqual([]);
    });
  });

  it("zoekt iconen op tag, ongeacht hoofdletters", () => {
    expect(names(getIconsByTag(icons, "TRANSPORT"))).toEqual(["mdi-bike"]);
  });

  // De zoekterm kan in de naam, een tag of een alias staan.
  it.each([
    { query: "tree", field: "naam", found: ["mdi-tree"] },
    { query: "outdoors", field: "tag", found: ["mdi-bike"] },
    { query: "cycle", field: "alias", found: ["mdi-bike"] },
  ])("zoekt op $field: '$query'", ({ query, found }) => {
    expect(names(searchIcons(icons, query))).toEqual(found);
  });

  it("maakt tagkeuzes met het aantal iconen, meest gebruikte eerst", () => {
    // De fiets telt twee keer mee, dus 'transport' en 'outdoors' elk twee keer.
    expect(getTagOptions([bike, tree, bike])).toEqual([
      { title: "transport (2)", value: "transport" },
      { title: "outdoors (2)", value: "outdoors" },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Zoekfragmenten, formulierregels en platte tekst
// ---------------------------------------------------------------------------

describe("getMatch en getMatches", () => {
  it("knipt het fragment af bij het opgegeven aantal spaties rond de zoekterm, ongeacht hoofdletters", () => {
    // Bij 1 spatie stopt het fragment bij de eerste spatie aan elke kant.
    expect(getMatch("one two BIKE three four five six", "bike", 1)).toBe(
      "... BIKE ...",
    );
  });

  it("geeft bij 0 spaties alleen de zoekterm, voor elke keer dat die voorkomt", () => {
    expect(getMatches("bike here far apart bike", "bike", 0)).toEqual([
      "...bike...",
      "...bike...",
    ]);
  });

  it("vindt niets bij een lege zoekterm", () => {
    expect(getMatches("text", "")).toEqual([]);
  });

  it("geeft undefined als de zoekterm niet voorkomt", () => {
    expect(getMatch("text", "missing")).toBeUndefined();
  });
});

describe("requiredRule", () => {
  it("meldt een leeg veld", () => {
    expect(requiredRule("")).toBe("Verplicht veld");
  });

  it("keurt een ingevuld veld goed", () => {
    expect(requiredRule("value")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Typecontroles voor onderwerpen
// ---------------------------------------------------------------------------

describe("isExistingIssue en isNewIssue", () => {
  const draft = { title: "Draft", description: "", tags: [] };

  it("ziet een onderwerp met id als bestaand", () => {
    expect(isExistingIssue({ id: 1 })).toBe(true);
  });

  it("ziet null niet als bestaand onderwerp", () => {
    expect(isExistingIssue(null)).toBe(false);
  });

  it("ziet een onderwerp zonder id als nieuw", () => {
    expect(isNewIssue(draft)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Uitschuifpaneel op mobiel
// ---------------------------------------------------------------------------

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
