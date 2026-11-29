// @vitest-environment jsdom
//
// Tests voor kleine composables: de kaart en de kaart-eventbus delen tussen
// componenten, het zijpaneel, de gedeelde snackbar, de socialmediapreview van
// een onderwerp en de queryopmaak van de router.
//
// Echt zijn Vue (provide/inject) en mitt. Nep zijn de Nuxt-functies:
// - useState: een gewone ref per sleutel (uit vueGlobals);
// - useSnackbar: onthoudt alleen welke meldingen getoond moesten worden;
// - useHead: onthoudt de callback, zodat de test de actuele metadata kan lezen;
// - useRequestURL: altijd op https://example.test;
// - useRuntimeConfig: organisatie "Test Organization".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import { mount, type VueWrapper } from "@vue/test-utils";
import type { Map } from "ol";
import { vueGlobals } from "./helpers/vue";
import type { Issue } from "../shared/types/Issue";
import { useMap } from "../app/composables/useMap";
import { useMapEventBus } from "../app/composables/useMapEventBus";
import { useMapMenu } from "../app/composables/useMapMenu";
import { useSharedSnackbar } from "../app/composables/useSharedSnackbar";
import { useIssueOpenGraph } from "../app/composables/useIssueOpenGraph";
import router from "../app/router.options";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const ORIGIN = "https://example.test";
/** De afmetingen die useIssueOpenGraph aan elke afbeeldings-URL toevoegt. */
const IMAGE_SIZE = "width=1200&height=630&maxBytes=1000000";

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let wrapper: VueWrapper | undefined;

beforeEach(() => {
  vueGlobals();
});
afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Head = {
  title?: string;
  meta?: Array<{ property?: string; name?: string; content: string }>;
};
let renderHead: () => Head;

/** Vervangt useHead e.d. en registreert de socialmediapreview voor `source`. */
function registerOpenGraph(source: Parameters<typeof useIssueOpenGraph>[0]) {
  vi.stubGlobal("useHead", (callback: () => Head) => {
    renderHead = callback;
  });
  vi.stubGlobal("useRequestURL", () => new URL(`${ORIGIN}/kaart/1`));
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { organization: { name: "Test Organization" } },
  }));
  useIssueOpenGraph(source);
}

/** De inhoud van een metatag, gezocht op `property` (og:) of `name`. */
function metaContent(key: string) {
  return renderHead().meta?.find(
    (meta) => meta.property === key || meta.name === key,
  )?.content;
}

function issue(fields: Partial<Issue>) {
  return { id: 1, title: "Issue", description: "", ...fields } as Issue;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("kaart delen tussen componenten", () => {
  const map = Promise.resolve({ id: "map" }) as unknown as Promise<Map>;

  /** Mount een ouder die de kaart aanbiedt en een kind dat `childSetup` draait. */
  function mountWithMap(childSetup: () => void) {
    const Child = defineComponent({
      setup() {
        childSetup();
        return () => null;
      },
    });
    const Parent = defineComponent({
      setup() {
        useMap().provideMap(map);
        const bus = useMapEventBus().provide();
        return () =>
          h("button", { onClick: () => bus.emit("startPoint") }, [h(Child)]);
      },
    });
    wrapper = mount(Parent);
  }

  it("een kindcomponent krijgt de kaart van de ouder via injectMap", () => {
    let injected: unknown;
    mountWithMap(() => (injected = useMap().injectMap()));
    expect(injected).toBe(map);
  });

  it("een kindcomponent krijgt de kaart van de ouder via requestMap", () => {
    let requested: unknown;
    mountWithMap(() => (requested = useMap().requestMap()));
    expect(requested).toBe(map);
  });

  it("een event van de ouder bereikt een luisteraar in een kindcomponent", async () => {
    const listener = vi.fn();
    mountWithMap(() => useMapEventBus().inject()!.on("startPoint", listener));

    await wrapper!.get("button").trigger("click");

    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("zijpaneel", () => {
  it("alle componenten zien of het zijpaneel open is", () => {
    const first = useMapMenu();
    const second = useMapMenu();

    first.open.value = true;

    expect(second.open.value).toBe(true);
  });
});

describe("gedeelde snackbar", () => {
  const showMessage = vi.fn();
  const showPersistent = vi.fn();

  beforeEach(() => {
    showMessage.mockClear();
    showPersistent.mockClear();
    vi.stubGlobal("useSnackbar", () => ({ showMessage, showPersistent }));
  });

  it("geeft een korte melding door", () => {
    useSharedSnackbar().showMessage("Saved");
    expect(showMessage).toHaveBeenCalledWith("Saved");
  });

  it("toont een blijvende melding standaard als waarschuwing", () => {
    useSharedSnackbar().showPersistent("Offline");
    expect(showPersistent).toHaveBeenCalledWith("Offline", "warning");
  });

  it("toont een blijvende melding in de gekozen kleur", () => {
    useSharedSnackbar().showPersistent("Other", "info");
    expect(showPersistent).toHaveBeenCalledWith("Other", "info");
  });
});

describe("socialmediapreview van een onderwerp", () => {
  it("voegt de afbeelding toe met de afmetingen voor previews", () => {
    registerOpenGraph(issue({ imageUrl: "/api/issues/1/image" }));
    expect(metaContent("og:image")).toBe(
      `${ORIGIN}/api/issues/1/image?${IMAGE_SIZE}`,
    );
  });

  it("noemt geen breedte of hoogte van de afbeelding", () => {
    registerOpenGraph(issue({ imageUrl: "/api/issues/1/image" }));
    expect(metaContent("og:image:width")).toBeUndefined();
    expect(metaContent("og:image:height")).toBeUndefined();
  });

  it("gebruikt de omschrijving zonder HTML", () => {
    registerOpenGraph(issue({ description: "<p>Hello</p>" }));
    expect(metaContent("description")).toBe("Hello");
  });

  it("gebruikt 'Onderwerp' als titel als het onderwerp geen titel heeft", () => {
    registerOpenGraph(issue({ title: "" }));
    expect(renderHead().title).toBe("Onderwerp");
  });

  it("heeft geen afbeelding als het onderwerp geen afbeelding heeft", () => {
    registerOpenGraph(issue({ imageUrl: null }));
    expect(metaContent("og:image")).toBeUndefined();
  });

  describe("bij een wisselend onderwerp", () => {
    const current = ref<Issue | null>(null);

    beforeEach(() => {
      current.value = null;
      registerOpenGraph(current);
    });

    it("is leeg zolang er geen onderwerp is", () => {
      expect(renderHead()).toEqual({});
    });

    it("plakt de afmetingen achter een bestaande query van de afbeelding", () => {
      current.value = issue({ imageUrl: "/api/issues/1/image?v=first" });
      expect(metaContent("og:image")).toBe(
        `${ORIGIN}/api/issues/1/image?v=first&${IMAGE_SIZE}`,
      );
    });

    it("toont de nieuwe afbeelding als die verandert", () => {
      current.value = issue({ imageUrl: "/api/issues/1/image?v=first" });
      current.value = issue({ imageUrl: "/api/issues/1/image?v=changed" });

      const expected = `${ORIGIN}/api/issues/1/image?v=changed&${IMAGE_SIZE}`;
      expect(metaContent("og:image")).toBe(expected);
      expect(metaContent("twitter:image")).toBe(expected);
    });

    it("toont de URL en afbeelding van een ander geselecteerd onderwerp", () => {
      current.value = issue({ slug: "first", imageUrl: "/api/issues/1/image" });
      current.value = issue({
        id: 2,
        slug: "second",
        imageUrl: "/api/issues/2/image",
      });

      expect(metaContent("og:url")).toBe(`${ORIGIN}/kaart/second`);
      expect(metaContent("twitter:image")).toBe(
        `${ORIGIN}/api/issues/2/image?${IMAGE_SIZE}`,
      );
    });

    it("wordt weer leeg als het onderwerp wordt gewist", () => {
      current.value = issue({ imageUrl: "/api/issues/1/image" });
      current.value = null;
      expect(renderHead()).toEqual({});
    });
  });
});

describe("query in de URL", () => {
  it("laat + als scheidingsteken tussen tags leesbaar en codeert andere tekens", () => {
    expect(router.stringifyQuery({ tag: "bike+safe", search: "A&B" })).toBe(
      "tag=bike+safe&search=A%26B",
    );
  });
});
