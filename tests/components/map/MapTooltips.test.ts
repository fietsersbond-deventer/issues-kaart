// @vitest-environment jsdom
//
// Tests voor de tooltip boven onderwerpen op de kaart (MapTooltips.vue, met de
// echte MapTooltip en MapClusterTooltip erin). De onderwerpen zijn echte
// OpenLayers-features.
//
// Gemockt zijn:
// - de kaart: houdt de listeners bij, geeft bij `getFeaturesAtPixel` de
//   features in `hits` terug en rekent pixels om met PIXEL_TO_MAP;
// - ol-overlay: toont zijn inhoud en onthoudt zijn positie;
// - Tag: toont de naam of het label van de tag;
// - useTagsApi: kent alleen de tag "known", met de naam "Known tag".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import {
  computed,
  inject,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
} from "vue";
import { Feature } from "ol";
import type MapBrowserEvent from "ol/MapBrowserEvent";
import MapTooltips from "../../../app/components/map/MapTooltips.vue";
import MapTooltip from "../../../app/components/map/MapTooltip.vue";
import MapClusterTooltip from "../../../app/components/map/MapClusterTooltip.vue";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

/** De mock-kaart rekent een pixel om naar kaartcoördinaten door × 10. */
const PIXEL_TO_MAP = 10;
const MOUSE_PIXEL = [30, 40];

function issue(properties: Record<string, unknown> = {}) {
  return new Feature({
    title: "Route",
    imageUrl: "/photo.jpg",
    tags: ["known", "unknown"],
    ...properties,
  });
}

/** Een onderwerp in de categorie Fietsroutes, zoals in een cluster. */
function clusterMember(title: string) {
  return issue({
    title,
    imageUrl: "",
    tags: [],
    category: { name: "Fietsroutes" },
  });
}

/** Een cluster zoals OpenLayers dat maakt: de punten staan in `features`. */
function cluster(...members: Feature[]) {
  return new Feature({ features: members });
}

// ---------------------------------------------------------------------------
// Mock-kaart en stubs
// ---------------------------------------------------------------------------

type PointerListener = (event: Pick<MapBrowserEvent, "pixel">) => void;

const listeners = new Map<string, PointerListener>();
let hits: Feature[] | undefined = [];
const target = { style: { cursor: "" } };
const map = {
  on: (name: string, listener: PointerListener) =>
    listeners.set(name, listener),
  un: (name: string, listener: PointerListener) => {
    if (listeners.get(name) === listener) listeners.delete(name);
  },
  getFeaturesAtPixel: vi.fn(() => hits),
  getCoordinateFromPixel: ([x, y]: number[]) => [
    x! * PIXEL_TO_MAP,
    y! * PIXEL_TO_MAP,
  ],
  getTargetElement: vi.fn<() => typeof target | undefined>(),
};

const Overlay = {
  props: ["position"],
  template: '<div data-test="overlay"><slot /></div>',
};
const Tag = {
  props: ["tag"],
  template: '<span data-test="tag">{{ tag.name || tag.label }}</span>',
};

const getTag = vi.fn();
const editing = ref(false);

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let wrapper: VueWrapper;

function mountTooltips({ isDrawing = false, withMap = true } = {}) {
  wrapper = mount(MapTooltips, {
    props: { isDrawing },
    global: {
      provide: { map: withMap ? map : undefined },
      components: { MapTooltip, MapClusterTooltip },
      stubs: { "ol-overlay": Overlay, Tag },
    },
  });
}

/** Beweeg de muis naar `pixel`, met `features` daaronder. */
async function moveMouse(
  features: Feature[] | undefined,
  pixel: unknown[] = MOUSE_PIXEL,
) {
  hits = features;
  listeners.get("pointermove")!({ pixel } as MapBrowserEvent);
  await nextTick();
}

/** Beweeg de muis naar een onderwerp. */
async function hover(feature: Feature = issue(), pixel?: unknown[]) {
  await moveMouse([feature], pixel);
}

function tooltipVisible() {
  return wrapper.find('[data-test="overlay"]').exists();
}

function tooltipPosition() {
  return wrapper.getComponent(Overlay).props("position");
}

function tagTexts() {
  return wrapper.findAll('[data-test="tag"]').map((tag) => tag.text());
}

function clusterTitles() {
  return wrapper.findAll("ul li").map((item) => item.text());
}

/** De opties waarmee de tooltip de laatste keer naar onderwerpen zocht. */
function searchOptions() {
  return (
    map.getFeaturesAtPixel.mock.lastCall as unknown as [
      unknown,
      {
        hitTolerance: number;
        layerFilter: (layer: { getClassName(): string }) => boolean;
      },
    ]
  )[1];
}

beforeEach(() => {
  vi.clearAllMocks();
  listeners.clear();
  hits = [];
  target.style.cursor = "";
  map.getTargetElement.mockReturnValue(target);
  editing.value = false;
  getTag.mockImplementation((slug: string) =>
    slug === "known" ? { name: "Known tag" } : undefined,
  );

  // Nuxt importeert deze functies automatisch; in tests geven we ze zelf mee.
  for (const [name, value] of Object.entries({
    ref,
    shallowRef,
    inject,
    onMounted,
    onUnmounted,
    computed,
    watch,
  }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("useTagsApi", () => ({ getTag }));
  vi.stubGlobal("useIsEditing", () => ({ isEditing: editing }));
});

afterEach(() => {
  wrapper?.unmount();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Kaarttooltip: één onderwerp", () => {
  beforeEach(mountTooltips);

  it("toont de titel van het onderwerp onder de muis", async () => {
    await hover();
    expect(wrapper.text()).toContain("Route");
  });

  it("toont 'Geen titel' bij een onderwerp zonder titel", async () => {
    await hover(issue({ title: "" }));
    expect(wrapper.text()).toContain("Geen titel");
  });

  it("toont een verkleinde foto van het onderwerp", async () => {
    await hover();
    expect(wrapper.get("img").attributes("src")).toBe(
      "/photo.jpg?width=300&height=300",
    );
  });

  it("toont alleen de tags die bekend zijn", async () => {
    await hover();
    expect(tagTexts()).toEqual(["Known tag"]);
  });

  // Drie tags passen; bij meer komen er twee, plus een teller voor de rest.
  it.each([
    { tags: ["a", "b", "c"], shown: ["a", "b", "c"] },
    { tags: ["a", "b", "c", "d"], shown: ["a", "b", "+ 2"] },
  ])("toont van de tags $tags: $shown", async ({ tags, shown }) => {
    getTag.mockImplementation((slug: string) => ({ tag: slug, name: slug }));
    await hover(issue({ tags }));
    expect(tagTexts()).toEqual(shown);
  });

  it("laat geen foto en tags van het vorige onderwerp staan", async () => {
    await hover();
    await hover(issue({ imageUrl: "", tags: [] }));
    expect(wrapper.find("img").exists()).toBe(false);
    expect(tagTexts()).toEqual([]);
  });
});

describe("Kaarttooltip: cluster", () => {
  beforeEach(mountTooltips);

  it("toont het aantal punten en hun categorie", async () => {
    await hover(
      cluster(clusterMember("Fietsroute"), clusterMember("Stalling")),
    );
    expect(wrapper.text()).toContain("2 punten - Fietsroutes");
  });

  it("noemt de titels van alle punten", async () => {
    await hover(
      cluster(clusterMember("Fietsroute"), clusterMember("Stalling")),
    );
    expect(clusterTitles()).toEqual(["Fietsroute", "Stalling"]);
  });

  it("toont geen tags", async () => {
    await hover(
      cluster(clusterMember("Fietsroute"), clusterMember("Stalling")),
    );
    expect(tagTexts()).toEqual([]);
  });

  it("toont een cluster van één punt als dat ene onderwerp", async () => {
    await hover(cluster(clusterMember("Fietsroute")));
    expect(wrapper.text()).toContain("Fietsroute");
    expect(wrapper.text()).not.toContain("punten");
  });
});

describe("Kaarttooltip: plaats en cursor", () => {
  beforeEach(mountTooltips);

  it("staat 15 pixels boven de muisaanwijzer", async () => {
    await hover(issue(), [30, 40]);
    expect(tooltipPosition()).toEqual([
      30 * PIXEL_TO_MAP,
      (40 - 15) * PIXEL_TO_MAP,
    ]);
  });

  // Zonder geldige pixel blijft de tooltip waar hij was.
  it.each([
    { missing: "x", pixel: [undefined, 40] },
    { missing: "y", pixel: [30, undefined] },
  ])("blijft staan als $missing van de pixel ontbreekt", async ({ pixel }) => {
    await hover(issue(), [30, 40]);
    const previous = tooltipPosition();
    await hover(issue(), pixel);
    expect(tooltipPosition()).toEqual(previous);
  });

  it("toont een handje als cursor boven een onderwerp", async () => {
    await hover();
    expect(target.style.cursor).toBe("pointer");
  });

  it("toont de inhoud ook als de kaart geen doelelement heeft", async () => {
    map.getTargetElement.mockReturnValue(undefined);
    await hover();
    expect(tooltipVisible()).toBe(true);
  });

  it("zoekt onderwerpen met 3 pixels speling", async () => {
    await hover();
    expect(searchOptions().hitTolerance).toBe(3);
  });

  it("negeert de laag met gebieden", async () => {
    await hover();
    const { layerFilter } = searchOptions();
    expect(layerFilter({ getClassName: () => "area-layer" })).toBe(false);
    expect(layerFilter({ getClassName: () => "issues" })).toBe(true);
  });
});

describe("Kaarttooltip: verbergen", () => {
  beforeEach(mountTooltips);

  it.each([
    { description: "lege lijst", features: [] },
    { description: "geen lijst", features: undefined },
  ])(
    "verdwijnt met het handje als er niets onder de muis is ($description)",
    async ({ features }) => {
      await hover();
      await moveMouse(features);
      expect(tooltipVisible()).toBe(false);
      expect(target.style.cursor).toBe("");
    },
  );

  // Tijdens tekenen en bewerken zit een tooltip in de weg.
  describe.each([
    {
      mode: "tekenen",
      start: () => wrapper.setProps({ isDrawing: true }),
      stop: () => wrapper.setProps({ isDrawing: false }),
    },
    {
      mode: "bewerken",
      start: () => (editing.value = true),
      stop: () => (editing.value = false),
    },
  ])("tijdens $mode", ({ start, stop }) => {
    it("verdwijnt de tooltip met het handje", async () => {
      await hover();
      await start();
      await nextTick();
      expect(tooltipVisible()).toBe(false);
      expect(target.style.cursor).toBe("");
    });

    it("wordt niet naar onderwerpen gezocht", async () => {
      await start();
      await nextTick();
      await hover();
      expect(map.getFeaturesAtPixel).not.toHaveBeenCalled();
    });

    it("blijft de tooltip ook daarna weg tot de muis weer beweegt", async () => {
      await hover();
      await start();
      await stop();
      await nextTick();
      expect(tooltipVisible()).toBe(false);
    });

    it("verschijnt daarna bij een nieuwe muisbeweging het nieuwe onderwerp", async () => {
      await hover();
      await start();
      await stop();
      await hover(issue({ title: "Nieuw", imageUrl: "", tags: [] }));
      expect(wrapper.text()).toContain("Nieuw");
      expect(wrapper.find("img").exists()).toBe(false);
      expect(target.style.cursor).toBe("pointer");
    });
  });

  it("verdwijnt bij bewerken, ook als het kaartelement intussen weg is", async () => {
    await hover();
    map.getTargetElement.mockReturnValue(undefined);
    editing.value = true;
    await nextTick();
    expect(tooltipVisible()).toBe(false);
  });
});

describe("Kaarttooltip: starten in de bewerkmodus", () => {
  it("blijft verborgen nadat het tekenen binnen de bewerkmodus stopt", async () => {
    editing.value = true;
    mountTooltips({ isDrawing: true });
    await wrapper.setProps({ isDrawing: false });
    await hover();
    expect(map.getFeaturesAtPixel).not.toHaveBeenCalled();
    expect(tooltipVisible()).toBe(false);
  });
});

describe("Kaarttooltip: luisteren naar de kaart", () => {
  it("luistert naar muisbewegingen zolang de tooltip bestaat", () => {
    mountTooltips();
    expect([...listeners.keys()]).toEqual(["pointermove"]);
    wrapper.unmount();
    expect(listeners.size).toBe(0);
  });

  it("werkt zonder kaart en toont dan niets, ook niet bij bewerken", async () => {
    mountTooltips({ withMap: false });
    editing.value = true;
    await nextTick();
    editing.value = false;
    await nextTick();
    expect(listeners.size).toBe(0);
    expect(tooltipVisible()).toBe(false);
  });
});
