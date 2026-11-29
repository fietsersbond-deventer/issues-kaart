// @vitest-environment jsdom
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
import { mount } from "@vue/test-utils";
import { renderToString } from "vue/server-renderer";
import { resolveFocusTarget } from "../app/utils/mapFocusTarget";
vi.stubGlobal("defineStore", defineStore);
const { useSelectedIssue } =
  await import("../app/composables/useSelectedIssue");

let receive: (message: { type: string; payload: unknown }) => void;
let wrapper: ReturnType<typeof mount>;
let store: ReturnType<typeof useSelectedIssue>;
let route: { params: { id: string } };
const categories = ref<{ id: number; name: string }[]>([]);
const navigate = vi.fn();
const unsubscribe = vi.fn();
let reconnect: () => void = () => {};
const loadedIssue = {
  id: 1,
  title: "Onderwerp",
  geometry: { type: "Point", coordinates: [6, 52] },
};

beforeEach(async () => {
  vi.clearAllMocks();
  categories.value = [];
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
  vi.stubGlobal("useIsEditing", () => ({ isEditing: ref(false) }));
  vi.stubGlobal("useCategories", () => ({ categories }));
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

describe("geselecteerd onderwerp", () => {
  it("wacht bij slugnavigatie op het aangeklikte onderwerp zonder eerst het kaartoverzicht te tonen", async () => {
    let resolveIssue: (value: typeof loadedIssue) => void;
    vi.mocked(globalThis.$fetch).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveIssue = resolve;
      }),
    );
    store.selectedId = 2;
    route.params.id = "ander-onderwerp";
    await nextTick();
    expect(store.selectedId).toBe(2);
    expect(store.issue).toBeNull();
    const target = () =>
      resolveFocusTarget({
        prefer: "issue",
        areaBbox: [5, 51, 7, 53],
        selectedId: store.selectedId,
        issue: store.issue,
        filterActive: false,
        selectedIssues: [],
      });
    expect(target()).toBeUndefined();
    resolveIssue!({ ...loadedIssue, id: 2 });
    await nextTick();
    expect(target()).toMatchObject({ type: "issue", id: 2 });
  });

  it("waits for issue details before completing server rendering", async () => {
    setActivePinia(createPinia());
    let resolveIssue: (
      value: typeof loadedIssue & { slug: string; imageUrl: string },
    ) => void;
    vi.mocked(globalThis.$fetch).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveIssue = resolve;
      }),
    );
    let completed = false;
    let metadata: () => {
      meta?: Array<{ property?: string; name?: string; content: string }>;
    };
    vi.stubGlobal("useHead", (callback: typeof metadata) => {
      metadata = callback;
    });
    vi.stubGlobal(
      "useRequestURL",
      () => new URL("https://example.test/kaart/ssr-preview"),
    );
    vi.stubGlobal("useRuntimeConfig", () => ({
      public: { organization: { name: "Test Organization" } },
    }));
    const { useIssueOpenGraph } =
      await import("../app/composables/useIssueOpenGraph");
    const rendering = renderToString(
      h(
        defineComponent({
          setup() {
            const selected = useSelectedIssue();
            useIssueOpenGraph(
              computed(() =>
                selected.issue && "id" in selected.issue
                  ? selected.issue
                  : null,
              ),
            );
            return () => selected.issue?.title ?? "Loading";
          },
        }),
      ),
    ).then((html) => {
      completed = true;
      return html;
    });
    await nextTick();
    expect(completed).toBe(false);
    resolveIssue!({
      ...loadedIssue,
      title: "SSR issue title",
      slug: "ssr-preview",
      imageUrl: "/api/issues/1/image?v=ssr-version",
    });
    expect(await rendering).toContain("SSR issue title");
    expect(completed).toBe(true);
    const ogUrl =
      "https://example.test/api/issues/1/image?v=ssr-version&width=1200&height=630&maxBytes=1000000";
    expect(metadata!().meta).toContainEqual({
      property: "og:image",
      content: ogUrl,
    });
    expect(metadata!().meta).toContainEqual({
      name: "twitter:image",
      content: ogUrl,
    });
  });

  it("maakt een leeg concept bij het openen van een nieuw onderwerp", async () => {
    route.params.id = "new";
    await nextTick();
    expect(store.selectedId).toBeNull();
    expect(store.issue).toEqual({ title: "", description: "", tags: [] });
  });

  it("haalt een ander onderwerp op wanneer de route verandert", async () => {
    vi.mocked(globalThis.$fetch).mockResolvedValueOnce({
      ...loadedIssue,
      id: 2,
    });
    route.params.id = "2";
    await nextTick();
    await nextTick();
    expect(store.selectedId).toBe(2);
    expect(store.issue?.id).toBe(2);
  });

  it("laadt een onderwerp via de slug en houdt het numerieke ID voor websocketupdates", async () => {
    route.params.id = "de-brink-op-slot";
    await nextTick();
    await nextTick();
    expect(globalThis.$fetch).toHaveBeenLastCalledWith(
      "/api/issues/de-brink-op-slot",
    );
    expect(store.selectedId).toBe(1);
    expect(store.issue?.id).toBe(1);
  });

  it("blijft websocketberichten ontvangen nadat de pagina is verlaten, tot de store wordt opgeruimd", () => {
    wrapper.unmount();
    expect(unsubscribe).not.toHaveBeenCalled();
    store.$dispose();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("negeert berichten als er geen bestaand onderwerp is geselecteerd", () => {
    store.selectedId = null;
    receive({ type: "issue-deleted", payload: { id: 1 } });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("werkt het geselecteerde onderwerp bij vanuit een websocketbericht", () => {
    receive({
      type: "issue-modified",
      payload: {
        ...loadedIssue,
        title: "Gewijzigd",
        geometry: JSON.stringify(loadedIssue.geometry),
      },
    });
    expect(store.issue?.title).toBe("Gewijzigd");
  });

  it("decodeert geometrie en zoekt de categorie op bij een wijzigingsbericht", () => {
    categories.value = [{ id: 3, name: "Fietsroute" }];
    receive({
      type: "issue-modified",
      payload: {
        ...loadedIssue,
        legend_id: 3,
        geometry: JSON.stringify(loadedIssue.geometry),
      },
    });
    expect(store.issue?.geometry).toEqual(loadedIssue.geometry);
    expect(store.issue?.legend).toEqual(categories.value[0]);
  });

  it("behoudt gegevens als een categorie ontbreekt en negeert wijzigingen van andere onderwerpen", () => {
    receive({
      type: "issue-modified",
      payload: {
        ...loadedIssue,
        legend_id: 99,
        geometry: JSON.stringify(loadedIssue.geometry),
      },
    });
    expect(store.issue?.legend_id).toBe(99);
    receive({
      type: "issue-modified",
      payload: {
        ...loadedIssue,
        id: 2,
        title: "Ander",
        geometry: JSON.stringify(loadedIssue.geometry),
      },
    });
    expect(store.issue?.id).toBe(1);
  });

  it("navigeert terug naar de kaart wanneer het geselecteerde onderwerp wordt verwijderd", () => {
    receive({ type: "issue-deleted", payload: { id: 1, title: "Onderwerp" } });
    expect(navigate).toHaveBeenCalledWith({ path: "/kaart", query: undefined });
  });

  it("haalt het onderwerp uit de route op", () => {
    expect(store.selectedId).toBe(1);
    expect(store.issue).toEqual(loadedIssue);
  });

  it("blijft bij het onderwerp wanneer een ander onderwerp wordt verwijderd", () => {
    receive({
      type: "issue-deleted",
      payload: { id: 2, title: "Ander onderwerp" },
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("navigeert alleen terug naar de kaart als het onderwerp bij een bulkverwijdering hoort", () => {
    const bulk = (ids: number[]) => ({
      type: "issues-deleted",
      payload: { ids, deletedBy: "Ander", deletedByUserId: 2 },
    });
    receive(bulk([2, 3]));
    expect(navigate).not.toHaveBeenCalled();
    receive(bulk([3, 1]));
    expect(navigate).toHaveBeenCalledWith({ path: "/kaart", query: undefined });
  });
});

it("keeps the most recently selected issue when older requests resolve last", async () => {
  let resolveOld: (value: typeof loadedIssue) => void;
  let resolveNew: (value: typeof loadedIssue) => void;
  vi.mocked(globalThis.$fetch)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
    )
    .mockReturnValueOnce(
      new Promise((resolve) => {
        resolveNew = resolve;
      }),
    );
  route.params.id = "2";
  await nextTick();
  route.params.id = "3";
  await nextTick();
  resolveNew!({ ...loadedIssue, id: 3 });
  await nextTick();
  resolveOld!({ ...loadedIssue, id: 2 });
  await nextTick();
  expect(store.selectedId).toBe(3);
  expect(store.issue?.id).toBe(3);
});

it("clears stale details and exposes a missing issue instead of rejecting the route watcher", async () => {
  vi.mocked(globalThis.$fetch).mockRejectedValueOnce({ statusCode: 404 });
  route.params.id = "999";
  await nextTick();
  await nextTick();
  expect(store.issue).toBeNull();
  expect(store.loadError).toBe("Onderwerp niet gevonden");
});

it("reloads the selected issue after a notification connection recovers", async () => {
  vi.mocked(globalThis.$fetch).mockResolvedValueOnce({
    ...loadedIssue,
    title: "Updated while disconnected",
  });
  reconnect();
  await nextTick();
  await nextTick();
  expect(store.issue?.title).toBe("Updated while disconnected");
});

it("reports a load failure and clears it when another selection succeeds", async () => {
  vi.mocked(globalThis.$fetch).mockRejectedValueOnce(new Error("offline"));
  route.params.id = "2";
  await nextTick();
  await nextTick();
  expect(store.issue).toBeNull();
  expect(store.loadError).toBe("Onderwerp kon niet worden geladen");
  route.params.id = "3";
  await nextTick();
  await nextTick();
  expect(store.loadError).toBe("");
  expect(store.issue?.title).toBe("Onderwerp");
});

it("does not overwrite a newer selection with an older failed response", async () => {
  let rejectOld: (reason: unknown) => void;
  vi.mocked(globalThis.$fetch)
    .mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectOld = reject;
      }),
    )
    .mockResolvedValueOnce({ ...loadedIssue, id: 3 });
  route.params.id = "2";
  await nextTick();
  route.params.id = "3";
  await nextTick();
  await nextTick();
  rejectOld!({ statusCode: 404 });
  await nextTick();
  expect(store.issue?.id).toBe(3);
  expect(store.loadError).toBe("");
});

it("enriches fetched details with the selected category", async () => {
  categories.value = [{ id: 3, name: "Fietsroute" }];
  vi.mocked(globalThis.$fetch).mockResolvedValueOnce({
    ...loadedIssue,
    id: 2,
    legend_id: 3,
  });
  route.params.id = "2";
  await nextTick();
  await nextTick();
  expect(store.issue?.legend).toEqual(categories.value[0]);
});

it("enriches details when categories arrive after the issue", async () => {
  vi.mocked(globalThis.$fetch).mockResolvedValueOnce({
    ...loadedIssue,
    id: 2,
    legend_id: 3,
  });
  route.params.id = "2";
  await nextTick();
  await nextTick();
  categories.value = [{ id: 3, name: "Fietsroute" }];
  await nextTick();
  expect(store.issue?.legend).toEqual(categories.value[0]);
});
