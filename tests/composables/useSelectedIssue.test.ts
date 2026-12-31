// @vitest-environment jsdom
//
// Tests voor de store met het geselecteerde onderwerp (useSelectedIssue): laden
// uit de route, laadfouten, live-updates via de realtimeverbinding en wachten
// op het onderwerp tijdens server-side rendering.
//
// Echt zijn Vue, Pinia en de store zelf. Nep zijn de Nuxt-functies:
// - useRoute: een reactieve route; bij de start staat id "1" in de URL;
// - $fetch: geeft standaard `loadedIssue` (id 1, zonder slug) terug;
// - useRealtime: bewaart de luisteraar en de herverbindingshandler, zodat de
//   test serverberichten en een herverbinding kan nabootsen;
// - useCategories: een ref met categorieën, standaard leeg;
// - useIsEditing: een ref, bij de start niet aan het bewerken;
// - navigateTo: onthoudt alleen waarheen genavigeerd moest worden.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  defineComponent,
  h,
  nextTick,
  onScopeDispose,
  onUnmounted,
  reactive,
  ref,
  watch,
} from "vue";
import { createPinia, defineStore, setActivePinia } from "pinia";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { renderToString } from "vue/server-renderer";
import { resolveFocusTarget } from "../../app/utils/mapFocusTarget";
import { useIssueOpenGraph } from "../../app/composables/useIssueOpenGraph";
import { useIssueTerms } from "../../app/composables/useIssueTerms";

// De store roept bij het laden van zijn module al `defineStore` aan.
vi.stubGlobal("defineStore", defineStore);
const { useSelectedIssue } =
  await import("../../app/composables/useSelectedIssue");

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const loadedIssue = {
  id: 1,
  title: "Onderwerp",
  geometry: { type: "Point", coordinates: [6, 52] },
};
const CYCLE_ROUTE = { id: 3, name: "Fietsroute" };

/** Een wijzigingsbericht; de store gebruikt er alleen het id van. */
function modifiedMessage(id = loadedIssue.id) {
  return { type: "issue-modified", payload: { id } };
}

function bulkModifiedMessage(ids: number[]) {
  return {
    type: "issues-modified",
    payload: { ids, modifiedBy: "Ander", modifiedByUserId: 2 },
  };
}

function bulkDeletedMessage(ids: number[]) {
  return {
    type: "issues-deleted",
    payload: { ids, deletedBy: "Ander", deletedByUserId: 2 },
  };
}

/** Waar de store naartoe navigeert als het onderwerp verdwijnt. */
const BACK_TO_MAP = { path: "/kaart", query: undefined };

// ---------------------------------------------------------------------------
// Nep-Nuxt
// ---------------------------------------------------------------------------

let receive: (message: { type: string; payload: unknown }) => void;
let reconnect: () => void = () => {};
let route: { name?: string; params: { id?: string } };
const categories = ref<{ id: number; name: string }[]>([]);
const isEditing = ref(false);
const navigate = vi.fn();
const unsubscribe = vi.fn();

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let wrapper: VueWrapper;
let store: ReturnType<typeof useSelectedIssue>;

beforeEach(async () => {
  vi.clearAllMocks();
  categories.value = [];
  isEditing.value = false;
  route = reactive({ params: { id: "1" } });
  for (const [name, value] of Object.entries({
    computed,
    defineStore,
    onScopeDispose,
    onUnmounted,
    ref,
    watch,
  }))
    vi.stubGlobal(name, value);
  vi.stubGlobal("storeToRefs", (value: unknown) => value);
  vi.stubGlobal("useRoute", () => route);
  vi.stubGlobal("useIsEditing", () => ({ isEditing }));
  vi.stubGlobal("useCachedTexts", () => ({ getText: () => undefined }));
  vi.stubGlobal("useIssueTerms", useIssueTerms);
  vi.stubGlobal("useCategories", () => ({
    categories,
    getCategory: (id?: number) =>
      categories.value.find((category) => category.id === id),
  }));
  vi.stubGlobal("useRealtime", () => ({
    onReconnect: (handler: () => void) => {
      reconnect = handler;
      return vi.fn();
    },
    subscribe: (listener: typeof receive) => {
      receive = listener;
      return unsubscribe;
    },
  }));
  vi.stubGlobal("$fetch", vi.fn().mockResolvedValue(loadedIssue));
  vi.stubGlobal("navigateTo", navigate);
  const pinia = createPinia();
  setActivePinia(pinia);
  wrapper = mount(
    defineComponent({
      setup() {
        store = useSelectedIssue();
        return () => null;
      },
    }),
    { global: { plugins: [pinia] } },
  );
  await nextTick();
});

afterEach(() => {
  store.$dispose();
  wrapper.unmount();
  vi.unstubAllGlobals();
});

function fetchMock() {
  return vi.mocked(globalThis.$fetch);
}

/** Laat het volgende verzoek wachten tot de test het beantwoordt. */
function deferNextFetch() {
  let resolve!: (issue: unknown) => void;
  let reject!: (reason: unknown) => void;
  fetchMock().mockReturnValueOnce(
    new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    }),
  );
  return { resolve, reject };
}

/** Zet een id of slug in de URL; laat het verzoek nog niet afronden. */
async function setRouteId(id: string) {
  route.params.id = id;
  await nextTick();
}

/** Zet een id of slug in de URL en wacht tot het onderwerp geladen is. */
async function openRoute(id: string) {
  await setRouteId(id);
  await nextTick();
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("onderwerp uit de route laden", () => {
  it("haalt het onderwerp uit de route op", () => {
    expect(store.selectedId).toBe(1);
    expect(store.issue).toEqual(loadedIssue);
  });

  it("haalt een ander onderwerp op als de route verandert", async () => {
    fetchMock().mockResolvedValueOnce({ ...loadedIssue, id: 2 });
    await openRoute("2");
    expect(store.selectedId).toBe(2);
    expect(store.issue?.id).toBe(2);
  });

  it("laadt een onderwerp via de slug en neemt het id over voor live-updates", async () => {
    await openRoute("de-brink-op-slot");
    expect(fetchMock()).toHaveBeenLastCalledWith(
      "/api/issues/de-brink-op-slot",
    );
    expect(store.selectedId).toBe(loadedIssue.id);
  });

  it("vervangt een id in de URL door de slug van het onderwerp", async () => {
    fetchMock().mockResolvedValueOnce({
      ...loadedIssue,
      id: 2,
      slug: "tweede",
    });
    await openRoute("2");
    expect(navigate).toHaveBeenCalledWith(
      { path: "/kaart/tweede", query: undefined },
      { replace: true },
    );
  });

  it("maakt een leeg concept bij het openen van een nieuw onderwerp", async () => {
    route.name = "kaart-new";
    delete route.params.id;
    await nextTick();

    expect(store.selectedId).toBeNull();
    expect(store.issue).toEqual({ title: "", description: "", tags: [] });
  });

  it("maakt een leeg concept zodra een nieuw onderwerp begint, nog voor de route wijzigt", async () => {
    await openRoute("2");

    store.startNewIssue();

    expect(store.selectedId).toBeNull();
    expect(store.issue).toEqual({ title: "", description: "", tags: [] });
  });

  it("behoudt het concept als de route daarna wijzigt", async () => {
    store.startNewIssue();
    store.issue!.title = "Getypt";

    route.name = "kaart-new";
    delete route.params.id;
    await nextTick();

    expect(store.issue!.title).toBe("Getypt");
    expect(isEditing.value).toBe(true);
  });

  it("heeft geen onderwerp op de kaartpagina, ook niet na een concept", async () => {
    store.startNewIssue();
    route.name = "kaart-new";
    delete route.params.id;
    await nextTick();

    route.name = "kaart";
    await nextTick();

    expect(store.selectedId).toBeNull();
    expect(store.issue).toBeNull();
  });

  it("geeft elk nieuw concept eigen tags", () => {
    store.startNewIssue();
    store.issue!.tags.push({ tag: "oud" } as never);

    store.startNewIssue();

    expect(store.issue!.tags).toEqual([]);
  });

  it("voegt de categorie toe aan het opgehaalde onderwerp", async () => {
    categories.value = [CYCLE_ROUTE];
    fetchMock().mockResolvedValueOnce({
      ...loadedIssue,
      id: 2,
      category_id: 3,
    });
    await openRoute("2");
    expect(store.issue?.category).toEqual(CYCLE_ROUTE);
  });

  it("voegt de categorie toe als de categorieën na het onderwerp binnenkomen", async () => {
    fetchMock().mockResolvedValueOnce({
      ...loadedIssue,
      id: 2,
      category_id: 3,
    });
    await openRoute("2");

    categories.value = [CYCLE_ROUTE];
    await nextTick();

    expect(store.issue?.category).toEqual(CYCLE_ROUTE);
  });

  it("laadt het onderwerp opnieuw na herverbinden", async () => {
    fetchMock().mockResolvedValueOnce({
      ...loadedIssue,
      title: "Updated while disconnected",
    });

    reconnect();
    await nextTick();
    await nextTick();

    expect(store.issue?.title).toBe("Updated while disconnected");
  });
});

describe("wisselen tussen onderwerpen", () => {
  /** Klikt op onderwerp 2, dat via zijn slug wordt geladen. */
  async function clickIssueWithSlug() {
    const request = deferNextFetch();
    store.selectedId = 2;
    await setRouteId("ander-onderwerp");
    return request;
  }

  it("behoudt bij een slug de selectie terwijl het onderwerp laadt", async () => {
    await clickIssueWithSlug();
    expect(store.selectedId).toBe(2);
    expect(store.issue).toBeNull();
  });

  it("de kaart wacht op het aangeklikte onderwerp, zonder eerst het overzicht te tonen", async () => {
    const focusTarget = () =>
      resolveFocusTarget({
        prefer: "issue",
        areaBbox: [5, 51, 7, 53],
        selectedId: store.selectedId,
        issue: store.issue,
        filterActive: false,
        selectedIssues: [],
      });
    const request = await clickIssueWithSlug();
    expect(focusTarget()).toBeUndefined();

    request.resolve({ ...loadedIssue, id: 2 });
    await nextTick();

    expect(focusTarget()).toMatchObject({ type: "issue", id: 2 });
  });

  it("houdt het laatst gekozen onderwerp als een eerder verzoek later antwoordt", async () => {
    const older = deferNextFetch();
    const newer = deferNextFetch();
    await setRouteId("2");
    await setRouteId("3");

    newer.resolve({ ...loadedIssue, id: 3 });
    await nextTick();
    older.resolve({ ...loadedIssue, id: 2 });
    await nextTick();

    expect(store.selectedId).toBe(3);
    expect(store.issue?.id).toBe(3);
  });

  it("een later mislukt eerder verzoek overschrijft de nieuwe selectie niet", async () => {
    const older = deferNextFetch();
    fetchMock().mockResolvedValueOnce({ ...loadedIssue, id: 3 });
    await setRouteId("2");
    await openRoute("3");

    older.reject({ statusCode: 404 });
    await nextTick();

    expect(store.issue?.id).toBe(3);
    expect(store.loadError).toBe("");
  });
});

describe("laadfouten", () => {
  it("meldt een onbekend onderwerp als niet gevonden", async () => {
    fetchMock().mockRejectedValueOnce({ statusCode: 404 });
    await openRoute("999");
    expect(store.issue).toBeNull();
    expect(store.loadError).toBe("Onderwerp niet gevonden");
  });

  it("meldt andere fouten als niet geladen", async () => {
    fetchMock().mockRejectedValueOnce(new Error("offline"));
    await openRoute("2");
    expect(store.issue).toBeNull();
    expect(store.loadError).toBe("Onderwerp kon niet worden geladen");
  });

  it("wist de foutmelding als een volgend onderwerp wel laadt", async () => {
    fetchMock().mockRejectedValueOnce(new Error("offline"));
    await openRoute("2");

    await openRoute("3");

    expect(store.loadError).toBe("");
    expect(store.issue?.title).toBe(loadedIssue.title);
  });
});

describe("live-updates van het geselecteerde onderwerp", () => {
  it("haalt het onderwerp opnieuw op als het gewijzigd is", async () => {
    fetchMock().mockResolvedValueOnce({
      ...loadedIssue,
      description: "<p>Nieuwe tekst</p>",
    });

    receive(modifiedMessage());
    await flushPromises();

    expect(store.issue?.description).toBe("<p>Nieuwe tekst</p>");
  });

  it("haalt het onderwerp opnieuw op als het bij een bulkwijziging hoort", async () => {
    fetchMock().mockResolvedValueOnce({ ...loadedIssue, title: "In bulk" });

    receive(bulkModifiedMessage([loadedIssue.id, 9]));
    await flushPromises();

    expect(store.issue?.title).toBe("In bulk");
  });

  it("blijft het oude onderwerp tonen tot het nieuwe binnen is", () => {
    deferNextFetch();
    receive(modifiedMessage());
    expect(store.issue).toEqual(loadedIssue);
  });

  it("blijft het oude onderwerp tonen als het ophalen mislukt", async () => {
    fetchMock().mockRejectedValueOnce(new Error("offline"));

    receive(modifiedMessage());
    await flushPromises();

    expect(store.issue).toEqual(loadedIssue);
    expect(store.loadError).toBe("");
  });

  it("toont na twee wijzigingen de laatste, ook als de eerste later binnenkomt", async () => {
    const first = deferNextFetch();
    const second = deferNextFetch();
    receive(modifiedMessage());
    receive(modifiedMessage());

    second.resolve({ ...loadedIssue, title: "Tweede wijziging" });
    await flushPromises();
    first.resolve({ ...loadedIssue, title: "Eerste wijziging" });
    await flushPromises();

    expect(store.issue?.title).toBe("Tweede wijziging");
  });

  it("vervangt een inmiddels geopend onderwerp niet door een laat antwoord", async () => {
    const refresh = deferNextFetch();
    receive(modifiedMessage());
    deferNextFetch();
    await setRouteId("ander-onderwerp");

    refresh.resolve({ ...loadedIssue, title: "Laat antwoord" });
    await flushPromises();

    expect(store.issue).toBeNull();
  });

  it("toont het geopende onderwerp als het vorige tijdens het laden wijzigt", async () => {
    const opening = deferNextFetch();
    await setRouteId("ander-onderwerp");
    const refreshOfPrevious = deferNextFetch();
    receive(modifiedMessage());

    opening.resolve({ ...loadedIssue, id: 2, title: "Ander onderwerp" });
    await flushPromises();
    refreshOfPrevious.resolve(loadedIssue);
    await flushPromises();

    expect(store.issue?.title).toBe("Ander onderwerp");
  });

  it("haalt het onderwerp opnieuw op als het tijdens het laden wijzigt", async () => {
    const opening = deferNextFetch();
    await setRouteId("ander-onderwerp");
    receive(modifiedMessage(2));
    fetchMock().mockResolvedValueOnce({
      ...loadedIssue,
      id: 2,
      title: "Van een ander",
    });

    opening.resolve({ ...loadedIssue, id: 2, title: "Oude versie" });
    await flushPromises();

    expect(store.issue?.title).toBe("Van een ander");
    expect(store.isOutdated).toBe(false);
  });

  it("is verouderd tot de nieuwe versie binnen is", async () => {
    const refresh = deferNextFetch();
    receive(modifiedMessage());
    expect(store.isOutdated).toBe(true);

    refresh.resolve(loadedIssue);
    await flushPromises();

    expect(store.isOutdated).toBe(false);
  });

  it("blijft verouderd als het ophalen mislukt, tot een nieuwe poging lukt", async () => {
    fetchMock().mockRejectedValueOnce(new Error("offline"));
    receive(modifiedMessage());
    await flushPromises();
    expect(store.isOutdated).toBe(true);
    expect(store.refreshFailed).toBe(true);

    await store.refreshIssue();

    expect(store.isOutdated).toBe(false);
    expect(store.refreshFailed).toBe(false);
  });

  it("is niet verouderd na het openen van een ander onderwerp", async () => {
    fetchMock().mockRejectedValueOnce(new Error("offline"));
    receive(modifiedMessage());
    await flushPromises();

    await openRoute("ander-onderwerp");

    expect(store.isOutdated).toBe(false);
    expect(store.refreshFailed).toBe(false);
  });

  it("zoekt de categorie op", async () => {
    categories.value = [CYCLE_ROUTE];
    fetchMock().mockResolvedValueOnce({
      ...loadedIssue,
      category_id: CYCLE_ROUTE.id,
    });

    receive(modifiedMessage());
    await flushPromises();

    expect(store.issue?.category).toEqual(CYCLE_ROUTE);
  });

  it("negeert wijzigingen van andere onderwerpen", () => {
    fetchMock().mockClear();
    receive(modifiedMessage(2));
    expect(fetchMock()).not.toHaveBeenCalled();
  });

  it("gaat terug naar de kaart als het onderwerp wordt verwijderd", () => {
    receive({ type: "issue-deleted", payload: { id: 1, title: "Onderwerp" } });
    expect(navigate).toHaveBeenCalledWith(BACK_TO_MAP);
  });

  it("blijft bij het onderwerp als een ander onderwerp wordt verwijderd", () => {
    receive({
      type: "issue-deleted",
      payload: { id: 2, title: "Ander onderwerp" },
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("gaat terug naar de kaart als het onderwerp bij een bulkverwijdering hoort", () => {
    receive(bulkDeletedMessage([3, 1]));
    expect(navigate).toHaveBeenCalledWith(BACK_TO_MAP);
  });

  it("blijft bij het onderwerp als alleen andere onderwerpen in bulk verdwijnen", () => {
    receive(bulkDeletedMessage([2, 3]));
    expect(navigate).not.toHaveBeenCalled();
  });

  it("negeert berichten als er geen bestaand onderwerp is geselecteerd", () => {
    store.selectedId = null;
    receive({ type: "issue-deleted", payload: { id: 1 } });
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("wijziging van een ander tijdens het bewerken", () => {
  const changedByOther = { ...loadedIssue, title: "Van een ander" };

  function startTyping() {
    isEditing.value = true;
    store.issue = { ...loadedIssue, title: "Getypt" } as never;
  }

  it("behoudt de getypte tekst", async () => {
    startTyping();
    fetchMock().mockResolvedValue(changedByOther);

    receive(modifiedMessage());
    await flushPromises();

    expect(store.issue?.title).toBe("Getypt");
  });

  it("behoudt de getypte tekst als het bewerken begint tijdens het ophalen", async () => {
    const refresh = deferNextFetch();
    receive(modifiedMessage());
    startTyping();
    await nextTick();

    refresh.resolve(changedByOther);
    await flushPromises();

    expect(store.issue?.title).toBe("Getypt");
  });

  it("toont de nieuwste versie zodra het bewerken stopt", async () => {
    startTyping();
    await nextTick();
    fetchMock().mockResolvedValue(changedByOther);
    receive(modifiedMessage());

    isEditing.value = false;
    await flushPromises();

    expect(store.issue?.title).toBe("Van een ander");
  });

  it("haalt na het bewerken niets op als er niets gewijzigd is", async () => {
    startTyping();
    await nextTick();
    fetchMock().mockClear();

    isEditing.value = false;
    await flushPromises();

    expect(fetchMock()).not.toHaveBeenCalled();
  });

  it("toont de wijziging niet bij een onderwerp dat daarna wordt geopend", async () => {
    startTyping();
    receive(modifiedMessage());
    deferNextFetch();
    await setRouteId("ander-onderwerp");
    await flushPromises();

    expect(store.issue).toBeNull();
  });
});

describe("levensduur van de store", () => {
  it("blijft berichten ontvangen nadat de pagina is verlaten", () => {
    wrapper.unmount();
    expect(unsubscribe).not.toHaveBeenCalled();
  });

  it("stopt met luisteren als de store wordt opgeheven", () => {
    store.$dispose();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe("server-side rendering", () => {
  const ssrIssue = {
    ...loadedIssue,
    title: "SSR issue title",
    slug: "ssr-preview",
    imageUrl: "/api/issues/1/image?v=ssr-version",
  };

  type Head = {
    meta?: Array<{ property?: string; name?: string; content: string }>;
  };

  /**
   * Rendert op de server een pagina met het geselecteerde onderwerp en de
   * socialmediapreview ervan. Het onderwerp is pas geladen na `resolve`.
   */
  function renderOnServer() {
    setActivePinia(createPinia());
    const request = deferNextFetch();
    const state = { completed: false, head: (() => ({})) as () => Head };
    vi.stubGlobal("useHead", (callback: () => Head) => {
      state.head = callback;
    });
    vi.stubGlobal(
      "useRequestURL",
      () => new URL("https://example.test/kaart/ssr-preview"),
    );
    vi.stubGlobal("useRuntimeConfig", () => ({
      public: { organization: { name: "Test Organization" } },
    }));
    const Page = defineComponent({
      setup() {
        const selected = useSelectedIssue();
        useIssueOpenGraph(
          computed(() =>
            selected.issue && "id" in selected.issue ? selected.issue : null,
          ),
        );
        return () => selected.issue?.title ?? "Loading";
      },
    });
    const html = renderToString(h(Page)).then((html) => {
      state.completed = true;
      return html;
    });
    return { html, state, resolve: () => request.resolve(ssrIssue) };
  }

  /** De inhoud van een metatag, gezocht op `property` (og:) of `name`. */
  function metaContent(head: Head, key: string) {
    return head.meta?.find((meta) => meta.property === key || meta.name === key)
      ?.content;
  }

  it("rendert pas als het onderwerp geladen is", async () => {
    const { html, state, resolve } = renderOnServer();
    await nextTick();
    expect(state.completed).toBe(false);

    resolve();

    expect(await html).toContain("SSR issue title");
  });

  it("zet de afbeelding van het onderwerp in de socialmediapreview", async () => {
    const { html, state, resolve } = renderOnServer();
    resolve();
    await html;

    const imageUrl =
      "https://example.test/api/issues/1/image?v=ssr-version&width=1200&height=630&maxBytes=1000000";
    expect(metaContent(state.head(), "og:image")).toBe(imageUrl);
    expect(metaContent(state.head(), "twitter:image")).toBe(imageUrl);
  });
});
