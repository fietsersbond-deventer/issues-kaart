// @vitest-environment jsdom
//
// Tests voor het tonen, kiezen en tekenen van iconen, en voor het
// Street View-blok in de Quill-editor:
// - IconSelector.vue: raster met iconen om uit te kiezen, met zoeken;
// - iconCanvas: tekent een icoon in een gekleurde cirkel als PNG;
// - streetViewEmbedBlot: leert Quill het Street View-blok kennen.
//
// Nep zijn:
// - fetch (MDI-metadata) en $fetch (zoeken bij Iconify);
// - @iconify/vue loadIcon: geeft een icoon van 32 bij 16;
// - canvas en Image: de canvas onthoudt de getekende cirkels, Image laadt
//   meteen (of faalt meteen);
// - @vueup/vue-quill loadQuill: een Quill met een eenvoudige basisklasse.
// De klok is nep, zodat de test bepaalt wanneer wachttijden voorbij zijn.
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent } from "vue";
import { vueGlobals } from "./helpers/vue";
import { Field, uiStubs } from "./helpers/ui";
import IconSelector from "../app/components/IconSelector.vue";
import {
  createFallbackIconDataUrl,
  createIconCanvasDataUrl,
} from "../app/utils/iconCanvas";
import {
  ensureStreetViewEmbedBlotRegistered,
  type StreetViewEmbedValue,
} from "../app/utils/streetViewEmbedBlot";

const loadIcon = vi.hoisted(() => vi.fn());
const loadQuill = vi.hoisted(() => vi.fn());
vi.mock("@iconify/vue", () => ({ loadIcon }));
vi.mock("@vueup/vue-quill", () => ({ loadQuill }));

// ---------------------------------------------------------------------------
// Algemene opzet
// ---------------------------------------------------------------------------

const wrappers: VueWrapper[] = [];

beforeEach(() => {
  vueGlobals();
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// IconSelector
// ---------------------------------------------------------------------------

describe("IconSelector", () => {
  const ICON_COUNT = 40;
  const ICONS_PER_PAGE = 32;
  /** Zo lang wacht de keuzelijst na typen voordat hij Iconify doorzoekt. */
  const SEARCH_DELAY_MS = 300;

  /** Toont alleen de naam van het icoon. */
  const IconStub = defineComponent({
    name: "AppIconStub",
    props: ["icon"],
    template: "<span>{{ icon }}</span>",
  });
  const Tooltip = defineComponent({
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
  });

  const iconifySearch = vi.fn();
  let wrapper: VueWrapper;

  /**
   * De MDI-metadata bevat 40 iconen mdi-bike-0 … mdi-bike-39. Iconify vindt
   * bij elke zoekvraag mdi:bike-1 en tabler:bike.
   */
  async function mountSelector(modelValue?: string) {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: async () =>
          Array.from({ length: ICON_COUNT }, (_, index) => ({
            name: `bike-${index}`,
            tags: [index % 2 ? "bike" : "transport"],
            aliases: ["cycle"],
          })),
      }),
    );
    iconifySearch.mockReset();
    iconifySearch.mockResolvedValue({ icons: ["mdi:bike-1", "tabler:bike"] });
    vi.stubGlobal("$fetch", iconifySearch);
    wrapper = mount(IconSelector, {
      props: { modelValue },
      global: {
        stubs: {
          ...uiStubs,
          VSelect: Field,
          VTooltip: Tooltip,
          VPagination: Field,
          VProgressCircular: true,
          AppIcon: IconStub,
        },
      },
    });
    wrappers.push(wrapper);
    await flushPromises();
  }

  /** De namen van de iconen die nu in het raster staan. */
  const shownIcons = () =>
    wrapper.findAllComponents(IconStub).map((icon) => icon.props("icon"));

  /** Typ een zoekterm en wacht tot de zoekvraag bij Iconify klaar is. */
  async function search(text: string) {
    // De eerste invoer is het zoekveld; tag en paginering zijn ook stubs met een invoer.
    await wrapper.get("input").setValue(text);
    await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS + 1);
    await flushPromises();
  }

  const chosenIcons = () =>
    wrapper.emitted("update:modelValue")?.map(([value]) => value) ?? [];

  it("toont de eerste pagina met 32 iconen", async () => {
    await mountSelector();
    expect(shownIcons()).toHaveLength(ICONS_PER_PAGE);
    expect(shownIcons()[0]).toBe("mdi-bike-0");
  });

  it("kiest een icoon met een klik", async () => {
    await mountSelector();
    await wrapper.findAll("button")[0]!.trigger("click");
    expect(chosenIcons()).toEqual(["mdi-bike-0"]);
  });

  it("maakt de keuze ongedaan bij een klik op het gekozen icoon", async () => {
    await mountSelector("mdi-bike-0");
    await wrapper.findAll("button")[0]!.trigger("click");
    expect(chosenIcons()).toEqual([undefined]);
  });

  it("toont een getypte Iconify-naam en de zoekresultaten van Iconify", async () => {
    await mountSelector();
    await search("tabler:bike");
    expect(iconifySearch).toHaveBeenCalledWith(
      "https://api.iconify.design/search",
      { query: { query: "tabler:bike", limit: 999 } },
    );
    // Eerst de getypte naam, dan de resultaten; mdi:bike-1 wordt mdi-bike-1.
    expect(shownIcons()).toEqual(["tabler:bike", "mdi-bike-1"]);
  });

  it("zoekt met een gekozen tag alleen binnen die tag", async () => {
    await mountSelector();
    // De tweede invoer is de tag; alleen de even nummers hebben "transport".
    await wrapper.findAll("input")[1]!.setValue("transport");
    await search("bike-1");
    expect(shownIcons()).toEqual([
      "mdi-bike-10",
      "mdi-bike-12",
      "mdi-bike-14",
      "mdi-bike-16",
      "mdi-bike-18",
    ]);
  });

  it("negeert spaties rond de zoekterm", async () => {
    await mountSelector();
    await wrapper.findAll("input")[1]!.setValue("transport");
    await search(" bike-10 ");
    expect(shownIcons()).toEqual(["mdi-bike-10"]);
  });

  it("toont weer alle iconen na het wissen van de zoekterm", async () => {
    await mountSelector();
    await search("tabler:bike");
    await search("");
    expect(shownIcons()).toHaveLength(ICONS_PER_PAGE);
  });
});

// ---------------------------------------------------------------------------
// iconCanvas
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// streetViewEmbedBlot
// ---------------------------------------------------------------------------

describe("ensureStreetViewEmbedBlotRegistered", () => {
  type BlotClass = {
    blotName: string;
    create(value: StreetViewEmbedValue): HTMLElement;
    value(node: HTMLElement): StreetViewEmbedValue;
  };
  /** Alle blotklassen die bij de nep-Quill geregistreerd zijn. */
  const registered: BlotClass[] = [];
  let Blot: BlotClass;

  const streetView: StreetViewEmbedValue = {
    lat: 52,
    lng: 6,
    heading: 10,
    pitch: 1,
    fov: 90,
    panoId: "pano",
    previewDataUrl: "data:preview",
    embedSrc: "https://embed.example.test",
  };

  // De registratie wordt in de module onthouden en gebeurt dus één keer per
  // testbestand; daarom registreren we hier één keer voor alle tests.
  beforeAll(async () => {
    /** Quills basisklasse voor blokken; maakt een lege div. */
    class BlockEmbed extends HTMLElement {
      static create() {
        return document.createElement("div");
      }
    }
    loadQuill.mockResolvedValue({
      import: () => BlockEmbed,
      register: (blot: BlotClass) => registered.push(blot),
    });
    await Promise.all([
      ensureStreetViewEmbedBlotRegistered(),
      ensureStreetViewEmbedBlotRegistered(),
    ]);
    Blot = registered[0]!;
  });

  it("registreert het blok één keer, ook bij gelijktijdige aanroepen", () => {
    expect(registered).toHaveLength(1);
  });

  it("registreert het blok onder de naam streetviewEmbed", () => {
    expect(Blot.blotName).toBe("streetviewEmbed");
  });

  it("leest de opgeslagen Street View-gegevens terug uit het gemaakte element", () => {
    expect(Blot.value(Blot.create(streetView))).toEqual(streetView);
  });

  it("geeft lege teksten voor een element zonder gegevens", () => {
    expect(Blot.value(document.createElement("div"))).toMatchObject({
      panoId: "",
      previewDataUrl: "",
      embedSrc: "",
    });
  });
});
