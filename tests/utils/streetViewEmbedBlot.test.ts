// @vitest-environment jsdom
//
// Leert Quill het Street View-blok kennen.
// Mocks: loadQuill geeft een Quill met een eenvoudige base class.
// De klok is gemockt, zodat de test bepaalt wanneer wachttijden voorbij zijn.
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { vueGlobals } from "../helpers/vue";
import {
  ensureStreetViewEmbedBlotRegistered,
  type StreetViewEmbedValue,
} from "../../app/utils/streetViewEmbedBlot";

const loadQuill = vi.hoisted(() => vi.fn());

vi.mock("@vueup/vue-quill", () => ({ loadQuill }));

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

describe("ensureStreetViewEmbedBlotRegistered", () => {
  type BlotClass = {
    blotName: string;
    create(value: StreetViewEmbedValue): HTMLElement;
    value(node: HTMLElement): StreetViewEmbedValue;
  };
  /** Alle blot-classes die bij de mock-Quill geregistreerd zijn. */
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
    /** Quills base class voor blokken; maakt een lege div. */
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
