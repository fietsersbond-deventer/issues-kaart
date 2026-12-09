// @vitest-environment jsdom
//
// Tests voor kleine hulpfuncties en composables in de browser: Street View in
// een omschrijving, MDI-iconen, zoekfragmenten, formulierregels, typecontroles
// voor onderwerpen en websocketberichten, en het uitschuifpaneel op mobiel.
//
// De DOM is jsdom. Nep zijn per onderwerp:
// - $fetch voor de lijst met MDI-iconen;
// - de fetch van @iconify/vue voor de iconen in de kaartmarkers;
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
  getTransportIcons,
  searchIcons,
  type MdiIcon,
} from "../app/utils/getAllMdiIcons";
import { _api, loadIcon } from "@iconify/vue";
import { configureLocalIconApi } from "../app/utils/configureLocalIconApi";
import {
  filterAvailableIcons,
  isMdiIconAvailable,
} from "../app/utils/validateMdiIcons";
import { requiredRule } from "../app/utils/requiredRule";
import { getMatch, getMatches } from "../app/utils/getMatch";
import { getPlainText } from "~~/shared/utils/getPlainText";
import { isExistingIssue, isNewIssue } from "../shared/types/Issue";
import {
  createWebSocketMessage,
  isIssueMessage,
  isLockMessage,
  isMessageOfType,
} from "../shared/types/WebSocketMessages";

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
    it("haalt de lijst bij de eigen server", async () => {
      const fetch = vi.fn().mockResolvedValue([bike]);
      vi.stubGlobal("$fetch", fetch);

      expect(await getAllMdiIcons()).toEqual([bike]);
      expect(fetch).toHaveBeenCalledWith("/api/icons/mdi");
    });

    it("geeft een lege lijst als de lijst niet geladen kan worden", async () => {
      vi.stubGlobal("$fetch", vi.fn().mockRejectedValue(new Error("offline")));
      expect(await getAllMdiIcons()).toEqual([]);
    });
  });

  it("zoekt iconen op tag, ongeacht hoofdletters", () => {
    expect(names(getIconsByTag(icons, "TRANSPORT"))).toEqual(["mdi-bike"]);
  });

  it("vindt vervoersiconen op categorie of tag", () => {
    expect(names(getTransportIcons(icons))).toEqual(["mdi-bike"]);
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

  describe("iconen voor de kaartmarkers", () => {
    it("haalt een icoon bij de eigen server in plaats van bij Iconify", async () => {
      const fetch = vi.fn().mockResolvedValue({
        status: 200,
        json: async () => ({
          prefix: "mdi",
          icons: { bike: { body: "<path/>" } },
          width: 24,
          height: 24,
        }),
      });
      _api.setFetch(fetch as unknown as typeof globalThis.fetch);
      configureLocalIconApi("https://kaart.example.test");

      const icon = await loadIcon("mdi:bike");

      expect(icon.body).toBe("<path/>");
      expect(String(fetch.mock.calls[0]![0])).toBe(
        "https://kaart.example.test/api/_nuxt_icon/mdi.json?icons=bike",
      );
    });
  });

  describe("isMdiIconAvailable", () => {
    /** Laat getComputedStyle voor de ::before van het icoon `content` geven. */
    function iconCssContent(content: string) {
      vi.spyOn(window, "getComputedStyle").mockReturnValue({
        getPropertyValue: () => content,
      } as unknown as CSSStyleDeclaration);
    }

    function failingStyleRead() {
      vi.spyOn(window, "getComputedStyle").mockImplementation(() => {
        throw new Error("unavailable");
      });
    }

    it("herkent een icoon met een teken in de CSS", () => {
      iconCssContent('"\\f123"');
      expect(isMdiIconAvailable("mdi-bike")).toBe(true);
    });

    it.each([{ content: "none" }, { content: '""' }, { content: "" }])(
      "herkent een ontbrekend icoon aan content $content",
      ({ content }) => {
        iconCssContent(content);
        expect(isMdiIconAvailable("mdi-bike")).toBe(false);
      },
    );

    it("ruimt het tijdelijke testelement op", () => {
      iconCssContent('"\\f123"');
      isMdiIconAvailable("mdi-bike");
      expect(document.body.children).toHaveLength(0);
    });

    it("houdt alleen beschikbare iconen over", () => {
      iconCssContent('"\\f123"');
      expect(filterAvailableIcons(["bike"])).toEqual(["bike"]);
    });

    it("geeft geen icoon en ruimt op als de stijl niet gelezen kan worden", () => {
      failingStyleRead();
      expect(filterAvailableIcons(["bike"])).toEqual([]);
      expect(document.body.children).toHaveLength(0);
    });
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

describe("getPlainText", () => {
  it("geeft de tekst zonder HTML en zonder scripts, met spaties tussen blokken", () => {
    expect(getPlainText("<p>One</p><script>bad()</script><p>Two</p>")).toBe(
      "One Two",
    );
  });

  it("geeft een lege tekst voor lege invoer", () => {
    expect(getPlainText("")).toBe("");
  });
});

// ---------------------------------------------------------------------------
// Typecontroles voor onderwerpen en websocketberichten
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

describe("websocketberichten", () => {
  const lockMessage = createWebSocketMessage("lockIssue", { issueId: 1 });

  it("herkent een vergrendelbericht", () => {
    expect(isLockMessage(lockMessage)).toBe(true);
  });

  it("herkent een bericht van een bepaald type", () => {
    expect(isMessageOfType(lockMessage, "lockIssue")).toBe(true);
  });

  it("herkent een bericht over een onderwerp", () => {
    expect(isIssueMessage({ type: "issue-created" })).toBe(true);
  });

  it.each([
    { description: "null", value: null },
    { description: "undefined", value: undefined },
    { description: "een tekst", value: "x" },
    { description: "een object zonder type", value: {} },
    { description: "een onbekend type", value: { type: "unknown" } },
  ])("weigert $description", ({ value }) => {
    expect(isLockMessage(value)).toBe(false);
    expect(isIssueMessage(value)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Uitschuifpaneel op mobiel
// ---------------------------------------------------------------------------

describe("useBottomSheet", () => {
  // Standaardinstellingen, in procenten van de schermhoogte.
  const DEFAULT_HEIGHT = 30;
  const MIN_HEIGHT = 10;
  const MAX_HEIGHT = 75;

  const selectedId = ref(1);

  /** Start het paneel op een mobiel scherm met onderwerp 1 gekozen. */
  function useSheet() {
    selectedId.value = 1;
    vi.stubGlobal("storeToRefs", (store: unknown) => store);
    vi.stubGlobal("useSelectedIssue", () => ({ selectedId }));
    vi.stubGlobal("useVDisplay", () => ({ mobile: ref(true) }));
    return scope.run(() => useBottomSheet())!;
  }

  /** Hoeveel procent het paneel groeit als je `pixels` omhoog sleept. */
  const percentFor = (pixels: number) => (pixels / window.innerHeight) * 100;

  const touch = (clientY: number) =>
    ({
      cancelable: true,
      preventDefault: vi.fn(),
      touches: [{ clientY }],
    }) as unknown as TouchEvent;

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

  // De vaste hoogtes zijn 30 en 75; het paneel springt naar de dichtstbijzijnde
  // als die binnen 10 procentpunt ligt.
  it.each([
    { released: 34, snapped: 30 },
    { released: 70, snapped: 75 },
  ])(
    "springt na loslaten op $released naar de vaste hoogte $snapped",
    ({ released, snapped }) => {
      const sheet = useSheet();
      sheet.setHeight(released);
      sheet.endDrag();
      expect(sheet.sheetHeight.value).toBe(snapped);
    },
  );

  it("blijft na slepen staan als er geen vaste hoogte dichtbij is", () => {
    // 50 ligt van beide vaste hoogtes meer dan 10 af.
    const sheet = useSheet();
    sheet.setHeight(50);
    sheet.endDrag();
    expect(sheet.sheetHeight.value).toBe(50);
  });

  it("gaat terug naar de standaardhoogte na reset", () => {
    const sheet = useSheet();
    sheet.setHeight(50);
    sheet.reset();
    expect(sheet.sheetHeight.value).toBe(DEFAULT_HEIGHT);
  });

  it("groeit als je het met de muis omhoog sleept", () => {
    const sheet = useSheet();
    sheet.startDragMouse(new MouseEvent("mousedown", { clientY: 100 }));
    document.dispatchEvent(new MouseEvent("mousemove", { clientY: 0 }));
    expect(sheet.sheetHeight.value).toBeCloseTo(
      DEFAULT_HEIGHT + percentFor(100),
    );
    document.dispatchEvent(new MouseEvent("mouseup"));
  });

  it("negeert muisbewegingen na het loslaten", () => {
    const sheet = useSheet();
    sheet.startDragMouse(new MouseEvent("mousedown", { clientY: 100 }));
    document.dispatchEvent(new MouseEvent("mousemove", { clientY: 0 }));
    document.dispatchEvent(new MouseEvent("mouseup"));
    const height = sheet.sheetHeight.value;
    document.dispatchEvent(new MouseEvent("mousemove", { clientY: 700 }));
    expect(sheet.sheetHeight.value).toBe(height);
  });

  it("groeit als je het met een vinger omhoog sleept", () => {
    const sheet = useSheet();
    sheet.startDrag(touch(100));
    sheet.onDrag(touch(0));
    sheet.endDrag();
    expect(sheet.sheetHeight.value).toBeCloseTo(
      DEFAULT_HEIGHT + percentFor(100),
    );
  });

  it("voorkomt dat de pagina meescrolt tijdens slepen met een vinger", () => {
    const sheet = useSheet();
    const start = touch(100);
    const move = touch(0);
    sheet.startDrag(start);
    sheet.onDrag(move);
    expect(start.preventDefault).toHaveBeenCalled();
    expect(move.preventDefault).toHaveBeenCalled();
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
