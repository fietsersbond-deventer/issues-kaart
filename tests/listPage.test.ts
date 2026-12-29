// @vitest-environment jsdom
//
// Tests voor de lijst met onderwerpen (pages/lijst/index.vue): zoeken, pagina's,
// acties per onderwerp, live bijwerken en selecteren.
//
// Echt zijn: de pagina, IssueSearchTable, TablePagination, de dialogen,
// IssueSelectionBar en de composables voor URL en selectie (met echte
// sessionStorage en localStorage van jsdom).
//
// Nep zijn:
// - de route en router: `route` is een reactief object; push en replace
// zetten alleen `route.query`;
// - Vuetify-onderdelen: eenvoudige stubs; dialogen zijn altijd zichtbaar;
// - VDataTableServer: toont per onderwerp de slots van de zichtbare kolommen;
// - useFetch: geeft `listResponse` terug, standaard twee van 12 resultaten;
// - useIssueLocks: onderwerpen in `lockedBy` worden door iemand anders
// bewerkt; `isConnected` bepaalt of er verbinding is;
// - useIssueEditLock: houdt in `heldLocks` bij welk bewerkslot de lijst vasthoudt;
// - useIssuesMethods, $fetch, useRealtime en useSnackbar: vi.fn's.
// De klok is nep, zodat de test bepaalt wanneer de zoekvertraging voorbij is.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, h, reactive, ref, watch, type Ref } from "vue";
import { vueGlobals } from "./helpers/vue";
import { Slot, uiStubs } from "./helpers/ui";
import List from "../app/pages/lijst/index.vue";
import IssueSearchTable from "../app/components/issue/IssueSearchTable.vue";
import TablePagination from "../app/components/TablePagination.vue";
import IssueEditDialog from "../app/components/issue/IssueEditDialog.vue";
import IssueBulkDeleteDialog from "../app/components/issue/IssueBulkDeleteDialog.vue";
import IssueDeleteDialog from "../app/components/issue/IssueDeleteDialog.vue";
import IssueInfoDialog from "../app/components/issue/IssueInfoDialog.vue";
import IssueCommentsDialog from "../app/components/issue/IssueCommentsDialog.vue";
import IssueSelectionBar from "../app/components/issue/IssueSelectionBar.vue";
import { useIssueEditAvailability } from "../app/composables/useIssueEditAvailability";
import { useIssueSelection } from "../app/composables/useIssueSelection";
import { useFilter } from "../app/composables/useFilter";
import { formatDbTimestamp } from "../app/utils/formatDbTimestamp";
import { useFilterQuery } from "../app/composables/useFilterQuery";
import { useListBulkActions } from "../app/composables/useListBulkActions";
import { useListQuery } from "../app/composables/useListQuery";
import { useListUrlState } from "../app/composables/useListUrlState";
import { parseSearchTerms } from "../shared/utils/parseSearchTerms";

/** Zo lang wacht de lijst na de laatste toetsaanslag voordat ze zoekt. */
const SEARCH_DEBOUNCE_MS = 300;

const DEFAULT_PAGE_SIZE = 10;

/** Zonder slug; wordt in de actietests door iemand anders bewerkt. */
const crossing = {
  id: 1,
  title: "Safe crossing",
  category_id: 1,
  tags: ["bike"],
  created_at: "2023-05-01 10:00:00",
  snippets: [{ text: "Safe crossing", source: "description" }],
  imageUrl: "/api/issues/1/image",
  comment_count: 2,
};

/** Met een categorie (99) die niet bestaat en zonder afbeelding. */
const parking = {
  id: 2,
  title: "Parking",
  category_id: 99,
  tags: [],
  created_at: "2023-06-02 10:00:00",
  snippets: [],
  imageUrl: null,
  comment_count: 0,
};

/** De server stuurt alleen de onderwerpen van de huidige pagina mee. */
const TOTAL_RESULTS = 12;

const CATEGORIES = [{ id: 1, name: "Routes", color: "#fff" }];
const mobile = ref(false);

const stubs = {
  ...uiStubs,
  VIcon: defineComponent({
    props: ["icon"],
    template: '<span class="test-icon">{{ icon }}<slot /></span>',
  }),
  VImg: defineComponent({
    name: "VImg",
    props: ["src"],
    template: '<img :src="src">',
  }),
  VProgressCircular: true,
  VTooltip: Slot,
  VPagination: defineComponent({
    name: "VPagination",
    props: ["modelValue", "length", "totalVisible", "showFirstLastPage"],
    emits: ["update:modelValue"],
    template: "<div />",
  }),
  VSelect: defineComponent({
    name: "VSelect",
    props: ["modelValue", "items"],
    emits: ["update:modelValue"],
    template: "<div />",
  }),
  TablePagination,
  IssueFilter: true,
};

const route = reactive({
  path: "/lijst",
  query: {} as Record<string, string>,
});

const navigate = ({ query }: { query: Record<string, string> }) => {
  route.query = query;
  return Promise.resolve();
};

const router = { push: vi.fn(navigate), replace: vi.fn(navigate) };
const navigateTo = vi.fn();
const useSeoMeta = vi.fn();
const ORGANIZATION_NAME = "Fietsersbond Testafdeling";
const wrappers: VueWrapper[] = [];

beforeEach(() => {
  vueGlobals();
  mobile.value = false;
  vi.stubGlobal("useVDisplay", () => ({ mobile }));
  vi.useFakeTimers();
  vi.stubGlobal("useTitle", vi.fn());
  useSeoMeta.mockReset();
  vi.stubGlobal("useSeoMeta", useSeoMeta);
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { organization: { name: ORGANIZATION_NAME } },
  }));
  navigateTo.mockReset();
  vi.stubGlobal("navigateTo", navigateTo);
  vi.stubGlobal("formatDbTimestamp", formatDbTimestamp);
  route.query = {};
  router.push.mockClear();
  router.replace.mockClear();
  vi.stubGlobal("useRoute", () => route);
  vi.stubGlobal("useRouter", () => router);
  vi.stubGlobal("useFilterQuery", useFilterQuery);
  vi.stubGlobal("useListBulkActions", useListBulkActions);
  vi.stubGlobal("useListQuery", useListQuery);
  vi.stubGlobal("useListUrlState", useListUrlState);
  vi.stubGlobal("useIssueSelection", useIssueSelection);
  vi.stubGlobal("storeToRefs", (x: unknown) => x);
  sessionStorage.clear();
  localStorage.clear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

let listResponse: Ref<{ items: object[]; total: number }>;

/** De opties waarmee de lijst useFetch aanriep. */
let fetchOptions: {
  query: Ref<Record<string, unknown>>;
  watch: unknown[];
};

const refreshList = vi.fn();
const showError = vi.fn();
const loggedIn = ref(true);
const isConnected = ref(true);

/** Onderwerpen die iemand anders bewerkt, met de naam van die persoon. */
const lockedBy = reactive(new Map<number, string>());

/** De onderwerpen waarvoor de lijst nu een bewerkslot vasthoudt. */
const heldLocks = new Set<number>();

const issuesMethods = {
  get: vi.fn(),
  getUpdatedBy: vi.fn(),
  remove: vi.fn(),
  removeMany: vi.fn(),
};

/** $fetch, voor het ophalen van alle ids bij "alle resultaten selecteren". */
const fetchIds = vi.fn();

let receiveRealtime: (message: { type: string }) => void;
let reconnect: () => void;
const unsubscribe = vi.fn();

beforeEach(() => {
  listResponse = ref({ items: [crossing, parking], total: TOTAL_RESULTS });
  refreshList.mockReset();
  showError.mockReset();
  loggedIn.value = true;
  isConnected.value = true;
  lockedBy.clear();
  heldLocks.clear();
  issuesMethods.get.mockReset().mockImplementation(async (id: number) => ({
    id,
    slug: "parking",
    title: "Parking",
    description: "Description",
  }));
  issuesMethods.getUpdatedBy.mockReset().mockResolvedValue({
    updated_by_name: "User",
    updated_at: "2024-01-01",
  });
  issuesMethods.remove.mockReset().mockResolvedValue(undefined);
  issuesMethods.removeMany.mockReset().mockResolvedValue({ ids: [] });
  fetchIds.mockReset().mockResolvedValue({ ids: [] });
  unsubscribe.mockReset();
});

function stubListServices() {
  vi.stubGlobal(
    "useFetch",
    vi.fn(async (_url: string, options: typeof fetchOptions) => {
      fetchOptions = options;
      return { data: listResponse, pending: ref(false), refresh: refreshList };
    }),
  );
  vi.stubGlobal("$fetch", fetchIds);
  vi.stubGlobal("useRealtime", () => ({
    onReconnect: (handler: () => void) => {
      reconnect = handler;
      return vi.fn();
    },
    subscribe: (listener: (message: { type: string }) => void) => {
      receiveRealtime = listener;
      return unsubscribe;
    },
  }));
  vi.stubGlobal("useTagsApi", () => ({
    getTag: (tag: string) => ({ tag, label: tag }),
  }));
  vi.stubGlobal("useUserSession", () => ({ loggedIn, user: ref(null) }));
  vi.stubGlobal("parseSearchTerms", parseSearchTerms);
  vi.stubGlobal("useIssueLocks", () => ({
    getEditAvailability: (id: number) => {
      const isLockedByOther = lockedBy.get(id) ?? false;
      return {
        isConnected: isConnected.value,
        isLockedByOther,
        canEdit: isConnected.value && !isLockedByOther,
      };
    },
  }));
  vi.stubGlobal("useIssueEditAvailability", useIssueEditAvailability);
  vi.stubGlobal("useIssueEditLock", (issueId: () => number | null) =>
    watch(
      issueId,
      (id, oldId) => {
        if (oldId != null) heldLocks.delete(oldId);
        if (id != null) heldLocks.add(id);
      },
      { immediate: true },
    ),
  );
  vi.stubGlobal("useIssuesMethods", () => issuesMethods);
  vi.stubGlobal("useSnackbar", () => ({ showError }));
  vi.stubGlobal("useCategories", () => ({
    getCategory: (id: number) =>
      CATEGORIES.find((category) => category.id === id),
  }));
  vi.stubGlobal("useFilter", useFilter);
  vi.stubGlobal("useMatomoTracking", () => ({
    trackSiteSearch: vi.fn(),
    trackEvent: vi.fn(),
  }));
}

/** Toont per onderwerp de slots van de kolommen in `headers`. */
const Table = defineComponent({
  name: "ServerTableBoundary",
  props: [
    "items",
    "itemsLength",
    "page",
    "itemsPerPage",
    "headers",
    "showSelect",
    "modelValue",
  ],
  emits: [
    "click:row",
    "update:page",
    "update:itemsPerPage",
    "update:modelValue",
  ],
  setup(props, { slots }) {
    return () =>
      h(
        "div",
        props.items.map((item: unknown) =>
          h(
            "div",
            props.headers.map(({ value }: { value: string }) =>
              slots[`item.${value}`]?.({ item }),
            ),
          ),
        ),
      );
  },
});

let wrapper: VueWrapper;

async function mountList() {
  stubListServices();
  wrapper = mount(
    defineComponent({
      components: { List },
      template: "<Suspense><List /></Suspense>",
    }),
    {
      global: {
        components: {
          IssueSearchTable,
          IssueEditDialog,
          IssueBulkDeleteDialog,
          IssueDeleteDialog,
          IssueInfoDialog,
          IssueCommentsDialog,
          IssueSelectionBar,
        },
        stubs: {
          ...stubs,
          VDataTableServer: Table,
          CategoryChip: true,
          Tag: true,
          IssueEditForm: defineComponent({
            name: "EditFormBoundary",
            emits: ["update:dialog"],
            template:
              '<button aria-label="Close editor" @click="$emit(\'update:dialog\', false)">Close</button>',
          }),
          IssueComments: defineComponent({
            name: "IssueCommentsBoundary",
            props: ["issueId"],
            template:
              '<div class="issue-comments-stub">Comments for {{ issueId }}</div>',
          }),
        },
      },
    },
  );
  wrappers.push(wrapper);
  await flushPromises();
}

function table() {
  return wrapper.getComponent(Table);
}

function hasButton(label: string) {
  return wrapper.find(`button[aria-label="${label}"]`).exists();
}

async function clickButton(label: string) {
  await wrapper.get(`button[aria-label="${label}"]`).trigger("click");
  await flushPromises();
}

/** De eerste knop waarvan de tekst `text` bevat. */
function buttonWithText(text: string) {
  return wrapper.findAll("button").find((b) => b.text().includes(text))!;
}

/** De querystring die de lijst nu naar de zoek-API stuurt. */
function requestedQuery() {
  return fetchOptions.query.value;
}

async function setRouteQuery(query: Record<string, string>) {
  route.query = query;
  await flushPromises();
}

async function emitFromTable(event: string, ...args: unknown[]) {
  table().vm.$emit(event, ...args);
  await flushPromises();
}

async function typeSearch(text: string) {
  await wrapper.get("input").setValue(text);
  await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
  await flushPromises();
}

function singleDeleteDialog() {
  return wrapper.getComponent(IssueDeleteDialog);
}

/** De dialoog voor het verwijderen van een selectie. */
function bulkDeleteDialog() {
  return wrapper.getComponent(IssueBulkDeleteDialog);
}

function confirmButton(dialog: VueWrapper) {
  return dialog.findAll("button").find((b) => b.text() === "Verwijderen")!;
}

describe("lijst: resultaten", () => {
  it("toont de gevonden onderwerpen en geeft het totaal door aan de tabel", async () => {
    await mountList();
    expect(wrapper.text()).toContain("Safe crossing");
    expect(table().props("itemsLength")).toBe(TOTAL_RESULTS);
  });

  it("geeft de pagina een beschrijving met de naam van de afdeling", async () => {
    await mountList();
    const { description } = useSeoMeta.mock.calls.at(-1)![0];
    expect(description()).toBe(
      `Alle onderwerpen van ${ORGANIZATION_NAME} in een lijst, met zoeken en filteren.`,
    );
  });

  it("vult bij elk onderwerp de categorie in, als die bestaat", async () => {
    await mountList();
    const categories = table()
      .props("items")
      .map((item: { category?: { name: string } }) => item.category?.name);
    expect(categories).toEqual(["Routes", undefined]);
  });

  it("toont een miniatuur van 300×300 alleen bij onderwerpen met een afbeelding", async () => {
    await mountList();
    expect(wrapper.findAll("img").map((img) => img.attributes("src"))).toEqual([
      "/api/issues/1/image?width=300&height=300",
    ]);
  });

  it("zoekt opnieuw na in- of uitloggen", async () => {
    await mountList();
    expect(fetchOptions.watch).toEqual([loggedIn]);
  });
});

describe("lijst: acties per onderwerp", () => {
  beforeEach(() => {
    lockedBy.set(crossing.id, "Test User");
  });

  /** De knoppen in de actiekolom van een onderwerp, op volgorde. */
  function actionCells(label: string) {
    return [
      ...wrapper.get(`button[aria-label="${label}"]`).element.parentElement!
        .children,
    ];
  }

  it("toont een slotje met de naam van wie het onderwerp bewerkt", async () => {
    await mountList();
    expect(
      wrapper
        .get('button[aria-label="Safe crossing bewerkt door Test User"]')
        .text(),
    ).toContain("mdi-lock-outline");
  });

  it("verbergt bewerken en verwijderen als iemand anders het onderwerp bewerkt", async () => {
    await mountList();
    expect(hasButton("Safe crossing bewerken")).toBe(false);
    expect(hasButton("Safe crossing verwijderen")).toBe(false);
  });

  it("toont bewerken en verwijderen bij een onderwerp dat niemand bewerkt", async () => {
    await mountList();
    expect(hasButton("Parking bewerken")).toBe(true);
    expect(hasButton("Parking verwijderen")).toBe(true);
  });

  it("houdt de knoppen uitgelijnd door een lege plek in te voegen als bewerken niet kan", async () => {
    await mountList();
    const locked = actionCells("Safe crossing bewerkt door Test User");
    // Slotje, lege plek, informatie, opmerkingen.
    expect(locked).toHaveLength(4);
    expect(locked[1]!.getAttribute("aria-hidden")).toBe("true");
    // De informatieknop staat bij elk onderwerp in de derde kolom.
    expect(locked[2]!.getAttribute("aria-label")).toBe(
      "Informatie over Safe crossing",
    );
    expect(actionCells("Parking bewerken")[2]!.getAttribute("aria-label")).toBe(
      "Informatie over Parking",
    );
  });

  it("toont bij elk onderwerp een knop voor opmerkingen", async () => {
    await mountList();
    expect(hasButton("Opmerkingen bij Safe crossing")).toBe(true);
    expect(hasButton("Opmerkingen bij Parking")).toBe(true);
  });

  it("opent de opmerkingen van het gekozen onderwerp", async () => {
    await mountList();
    expect(wrapper.find(".issue-comments-stub").exists()).toBe(false);
    await clickButton("Opmerkingen bij Safe crossing");
    expect(wrapper.get(".issue-comments-stub").text()).toBe("Comments for 1");
  });

  describe("zonder verbinding", () => {
    beforeEach(async () => {
      await mountList();
      isConnected.value = false;
      await flushPromises();
    });

    it("toont een uitgeschakelde knop die zegt dat de verbinding weg is", async () => {
      const offline = wrapper.get(
        'button[aria-label="Parking: verbinding verbroken"]',
      );
      expect(offline.attributes("disabled")).toBeDefined();
      expect(offline.text()).toContain("mdi-wifi-off");
    });

    it("toont de verbroken verbinding in plaats van het slotje", () => {
      expect(hasButton("Safe crossing: verbinding verbroken")).toBe(true);
      expect(hasButton("Safe crossing bewerkt door Test User")).toBe(false);
    });

    it("verbergt bewerken en verwijderen, maar houdt informatie beschikbaar", () => {
      expect(hasButton("Parking bewerken")).toBe(false);
      expect(hasButton("Parking verwijderen")).toBe(false);
      expect(hasButton("Informatie over Parking")).toBe(true);
    });

    it("toont de knoppen weer zodra de verbinding terug is", async () => {
      isConnected.value = true;
      await flushPromises();
      expect(hasButton("Safe crossing bewerkt door Test User")).toBe(true);
      expect(hasButton("Parking bewerken")).toBe(true);
    });
  });
});

describe("lijst: bewerken", () => {
  it("houdt het bewerkslot vast zolang de editor open is", async () => {
    await mountList();
    await clickButton("Parking bewerken");
    expect(heldLocks.has(parking.id)).toBe(true);
  });

  it("geeft het bewerkslot vrij als de editor sluit", async () => {
    await mountList();
    await clickButton("Parking bewerken");
    await clickButton("Close editor");
    expect(heldLocks.has(parking.id)).toBe(false);
  });

  it("meldt een fout als het onderwerp niet geladen kan worden", async () => {
    issuesMethods.get.mockRejectedValue(new Error("Network error"));
    await mountList();
    await clickButton("Parking bewerken");
    expect(showError).toHaveBeenCalledWith(
      "Onderwerp kon niet worden geladen om te bewerken",
    );
  });

  it("sluit de editor als iemand anders het onderwerp neemt terwijl het laadt", async () => {
    issuesMethods.get.mockImplementation(async (id: number) => {
      lockedBy.set(id, "Other User");
      return { id, slug: "parking", title: "Parking", description: "" };
    });
    await mountList();
    await clickButton("Parking bewerken");
    expect(showError).toHaveBeenCalledWith(
      "Onderwerp wordt door iemand anders bewerkt",
    );
    expect(hasButton("Close editor")).toBe(false);
  });

  it("houdt de editor open als het laden van een eerder gekozen onderwerp mislukt", async () => {
    const earlier = Promise.withResolvers();
    issuesMethods.get.mockReturnValueOnce(earlier.promise);
    await mountList();
    await clickButton("Safe crossing bewerken");
    await clickButton("Parking bewerken");
    earlier.reject(new Error("Network error"));
    await flushPromises();
    expect(hasButton("Close editor")).toBe(true);
    expect(heldLocks.has(parking.id)).toBe(true);
    expect(showError).not.toHaveBeenCalled();
  });
});

describe("lijst: verwijderen", () => {
  async function deleteParking() {
    await clickButton("Parking verwijderen");
    await confirmButton(singleDeleteDialog()).trigger("click");
    await flushPromises();
  }

  it("verwijdert het onderwerp na bevestigen en ververst de lijst", async () => {
    await mountList();
    await deleteParking();
    expect(issuesMethods.remove).toHaveBeenCalledWith(parking.id);
    expect(refreshList).toHaveBeenCalled();
  });

  it("meldt een fout als verwijderen mislukt", async () => {
    issuesMethods.remove.mockRejectedValue(new Error("Network error"));
    await mountList();
    await deleteParking();
    expect(showError).toHaveBeenCalledWith(
      "Onderwerp kon niet worden verwijderd",
    );
  });

  it("schakelt bevestigen uit zolang de verbinding weg is", async () => {
    await mountList();
    await clickButton("Parking verwijderen");
    isConnected.value = false;
    await flushPromises();
    expect(
      confirmButton(singleDeleteDialog()).attributes("disabled"),
    ).toBeDefined();
  });

  it("maakt bevestigen weer mogelijk als de verbinding terug is", async () => {
    await mountList();
    await clickButton("Parking verwijderen");
    isConnected.value = false;
    await flushPromises();
    isConnected.value = true;
    await flushPromises();
    expect(
      confirmButton(singleDeleteDialog()).attributes("disabled"),
    ).toBeUndefined();
  });
});

describe("lijst: informatie over een onderwerp", () => {
  async function openInfo() {
    await mountList();
    await clickButton("Informatie over Parking");
    return wrapper.getComponent(IssueInfoDialog).text();
  }

  it("toont wanneer het is aangemaakt en wie het het laatst wijzigde", async () => {
    const info = await openInfo();
    expect(info).toMatch(/Aangemaakt: 2 jun 2023/);
    expect(info).toMatch(/Laatst gewijzigd: 1 jan 2024.* door User/s);
  });

  it("laat de wijziging weg als die niet is vastgelegd", async () => {
    issuesMethods.getUpdatedBy.mockResolvedValue({
      updated_by_name: null,
      updated_at: null,
    });
    const info = await openInfo();
    expect(info).toContain("Aangemaakt: 2 jun 2023");
    expect(info).not.toContain("gewijzigd");
  });

  it("meldt een fout als de informatie niet geladen kan worden", async () => {
    issuesMethods.getUpdatedBy.mockRejectedValue(new Error("Network error"));
    await mountList();
    await clickButton("Informatie over Parking");
    expect(showError).toHaveBeenCalledWith(
      "Informatie kon niet worden geladen",
    );
  });

  it("toont alleen de informatie van het laatst gekozen onderwerp", async () => {
    // Het antwoord voor onderwerp 1 komt pas na 100 ms, dat voor 2 meteen.
    issuesMethods.getUpdatedBy.mockImplementation((id: number) =>
      id === crossing.id
        ? new Promise((resolve) =>
            setTimeout(
              () =>
                resolve({
                  updated_by_name: "User 1",
                  updated_at: "2024-01-01",
                }),
              100,
            ),
          )
        : Promise.resolve({
            updated_by_name: "User 2",
            updated_at: "2024-01-02",
          }),
    );
    await mountList();
    await clickButton("Informatie over Safe crossing");
    await clickButton("Informatie over Parking");
    await vi.advanceTimersByTimeAsync(150);
    await flushPromises();
    const info = wrapper.getComponent(IssueInfoDialog).text();
    expect(info).toContain("User 2");
    expect(info).not.toContain("User 1");
  });

  it("houdt de informatie open als een eerder gekozen onderwerp mislukt", async () => {
    const earlier = Promise.withResolvers();
    issuesMethods.getUpdatedBy.mockReturnValueOnce(earlier.promise);
    await mountList();
    await clickButton("Informatie over Safe crossing");
    await clickButton("Informatie over Parking");
    earlier.reject(new Error("Network error"));
    await flushPromises();
    expect(wrapper.getComponent(IssueInfoDialog).props("open")).toBe(true);
    expect(showError).not.toHaveBeenCalled();
  });

  it("blijft laden als alleen het antwoord voor een eerder gekozen onderwerp binnen is", async () => {
    const earlier = Promise.withResolvers();
    issuesMethods.getUpdatedBy
      .mockReturnValueOnce(earlier.promise)
      .mockReturnValueOnce(new Promise(() => {}));
    await mountList();
    await clickButton("Informatie over Safe crossing");
    await clickButton("Informatie over Parking");
    earlier.resolve({ updated_by_name: "User 1", updated_at: "2024-01-01" });
    await flushPromises();
    expect(wrapper.getComponent(IssueInfoDialog).text()).not.toContain(
      "Laatst gewijzigd",
    );
  });
});

describe("lijst: naar een onderwerp gaan", () => {
  beforeEach(() => {
    route.query = { cat: "1", tag: "bike", other: "x" };
  });

  it("opent het onderwerp op de kaart en neemt alleen de filters mee", async () => {
    await mountList();
    await emitFromTable("click:row", new Event("click"), { item: crossing });
    expect(navigateTo).toHaveBeenCalledWith({
      path: "/kaart/1",
      query: { cat: "1", tag: "bike" },
    });
  });

  it("gebruikt de slug in het adres als het onderwerp er een heeft", async () => {
    await mountList();
    await emitFromTable("click:row", new Event("click"), {
      item: { id: 2, slug: "parking" },
    });
    expect(navigateTo).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/kaart/parking" }),
    );
  });
});

describe("lijst: pagina's", () => {
  function paginations() {
    return wrapper.findAllComponents(TablePagination);
  }
  function bottomPager() {
    return paginations()[1]!.getComponent({ name: "VPagination" });
  }

  it("zet een andere pagina met push in de URL, zodat de terugknop werkt", async () => {
    route.query = { cat: "1", other: "x" };
    await mountList();
    await emitFromTable("update:page", 2);
    expect(router.push).toHaveBeenLastCalledWith({
      query: { cat: "1", other: "x", page: "2" },
    });
    expect(table().props("page")).toBe(2);
  });

  it("toont boven en onder de tabel paginering met het bereik van de pagina", async () => {
    route.query = { page: "2" };
    await mountList();
    expect(paginations()).toHaveLength(2);
    // Pagina 2 van 10 per pagina: resultaat 11 tot en met 12.
    expect(paginations()[0]!.text()).toContain("11–12 van 12");
  });

  it("toont op een breed scherm zeven knoppen en de knoppen voor eerste en laatste pagina", async () => {
    route.query = { page: "2" };
    await mountList();
    expect(bottomPager().props()).toMatchObject({
      modelValue: 2,
      length: Math.ceil(TOTAL_RESULTS / DEFAULT_PAGE_SIZE),
      totalVisible: 7,
      showFirstLastPage: true,
    });
  });

  it("toont op mobiel minder knoppen, zodat ze op het scherm passen", async () => {
    mobile.value = true;
    await mountList();
    expect(bottomPager().props()).toMatchObject({
      totalVisible: 5,
      showFirstLastPage: false,
    });
  });

  it("haalt de pagina uit de URL bij terugkeer naar pagina 1", async () => {
    route.query = { page: "2" };
    await mountList();
    bottomPager().vm.$emit("update:modelValue", 1);
    await flushPromises();
    expect(route.query.page).toBeUndefined();
    expect(
      paginations()[0]!
        .getComponent({ name: "VPagination" })
        .props("modelValue"),
    ).toBe(1);
  });

  it("gaat bij een ander filter terug naar pagina 1 zonder extra stap in de geschiedenis", async () => {
    route.query = { cat: "1", page: "3" };
    await mountList();
    await setRouteQuery({ cat: "2", page: "3" });
    expect(route.query).toEqual({ cat: "2" });
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
  });

  describe("paginagrootte", () => {
    it("zet een andere paginagrootte in de URL en begint op pagina 1", async () => {
      route.query = { s: "parking", page: "2" };
      await mountList();
      await emitFromTable("update:itemsPerPage", 25);
      expect(route.query).toEqual({ s: "parking", pageSize: "25" });
    });

    it("vraagt de gekozen paginagrootte op bij de server", async () => {
      await mountList();
      await emitFromTable("update:itemsPerPage", 25);
      expect(table().props("itemsPerPage")).toBe(25);
      expect(requestedQuery()).toMatchObject({ itemsPerPage: 25 });
    });

    it("laat de standaardgrootte weg uit de URL", async () => {
      route.query = { s: "parking", pageSize: "25" };
      await mountList();
      await emitFromTable("update:itemsPerPage", DEFAULT_PAGE_SIZE);
      expect(route.query).toEqual({ s: "parking" });
    });

    it("gebruikt de standaardgrootte als de URL meer dan 100 vraagt", async () => {
      // De zoek-API geeft hoogstens 100 onderwerpen per pagina.
      route.query = { pageSize: "500" };
      await mountList();
      expect(table().props("itemsPerPage")).toBe(DEFAULT_PAGE_SIZE);
    });
  });
});

describe("lijst: zoeken", () => {
  it("zet de zoekterm na een korte pauze als ?s= in de URL en behoudt de rest", async () => {
    route.query = { cat: "1", tag: "bike", other: "x" };
    await mountList();
    await typeSearch("crossing");
    expect(route.query).toEqual({
      cat: "1",
      tag: "bike",
      other: "x",
      s: "crossing",
    });
  });

  it("gaat bij een nieuwe zoekterm terug naar pagina 1", async () => {
    route.query = { page: "2" };
    await mountList();
    await typeSearch("crossing");
    expect(route.query.page).toBeUndefined();
    expect(table().props("page")).toBe(1);
  });

  it("stuurt zoekterm, pagina, paginagrootte en alleen de filters naar de server", async () => {
    route.query = { cat: "1", tag: "bike", other: "x", s: "crossing" };
    await mountList();
    expect(requestedQuery()).toEqual({
      page: 1,
      search: "crossing",
      itemsPerPage: DEFAULT_PAGE_SIZE,
      cat: "1",
      tag: "bike",
    });
  });

  it("onthoudt zoekterm en filters voor de link naar de lijst, zonder andere parameters", async () => {
    route.query = { cat: "1", tag: "bike", other: "x", s: "crossing" };
    await mountList();
    expect(globalThis.useState("last-list-query", () => ({})).value).toEqual({
      cat: "1",
      tag: "bike",
      s: "crossing",
    });
  });

  it("neemt een zoekterm uit de URL over bij terug- en vooruitbladeren", async () => {
    await mountList();
    await setRouteQuery({ s: "parking" });
    expect((wrapper.get("input").element as HTMLInputElement).value).toBe(
      "parking",
    );
    expect(requestedQuery()).toMatchObject({ search: "parking" });
  });
});

describe("lijst: live bijwerken", () => {
  // Wijzigingen in onderwerpen en opmerkingen veranderen de resultaten.
  it.each(["issue-created", "comment-deleted"])(
    "ververst de resultaten bij het bericht %s",
    async (type) => {
      await mountList();
      receiveRealtime({ type });
      expect(refreshList).toHaveBeenCalledTimes(1);
    },
  );

  it("ververst niet bij andere berichten", async () => {
    await mountList();
    receiveRealtime({ type: "lock-acquired" });
    expect(refreshList).not.toHaveBeenCalled();
  });

  it("ververst de resultaten na het herstellen van de verbinding", async () => {
    await mountList();
    reconnect();
    await flushPromises();
    expect(refreshList).toHaveBeenCalledTimes(1);
  });

  it("stopt met luisteren als de lijst wordt verlaten", async () => {
    await mountList();
    wrapper.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe("lijst: onderwerpen selecteren", () => {
  /** De knop van de lijst zelf waarmee selecteren begint. */
  function startButton() {
    return wrapper.find('button[aria-label="Selecteren"]');
  }

  async function startSelecting() {
    await startButton().trigger("click");
    await flushPromises();
  }

  async function select(ids: number[]) {
    await emitFromTable("update:modelValue", ids);
  }

  function selectedIds() {
    return table().props("modelValue");
  }

  describe("voordat het selecteren begint", () => {
    it("toont de tabel zonder vinkjes en zonder selectiebalk", async () => {
      await mountList();
      expect(table().props("showSelect")).toBe(false);
      expect(wrapper.findComponent(IssueSelectionBar).exists()).toBe(false);
    });

    it("toont de knop Selecteren aan een ingelogde gebruiker", async () => {
      await mountList();
      expect(startButton().exists()).toBe(true);
    });

    it("toont de knop Selecteren niet als de gebruiker niet is ingelogd", async () => {
      loggedIn.value = false;
      await mountList();
      expect(startButton().exists()).toBe(false);
    });

    it("linkt de titels naar het onderwerp", async () => {
      await mountList();
      expect(wrapper.find("a").exists()).toBe(true);
    });
  });

  describe("tijdens het selecteren", () => {
    beforeEach(async () => {
      lockedBy.set(7, "Other User");
      await mountList();
      await startSelecting();
    });

    it("toont vinkjes en vervangt de knop Selecteren door de selectiebalk", () => {
      expect(table().props("showSelect")).toBe(true);
      expect(startButton().exists()).toBe(false);
      expect(wrapper.findComponent(IssueSelectionBar).exists()).toBe(true);
    });

    it("toont geen links en geen actiekolom, zodat een klik op een rij selecteert", () => {
      expect(wrapper.find("a").exists()).toBe(false);
      expect(
        table()
          .props("headers")
          .map((h: { value: string }) => h.value),
      ).not.toContain("actions");
    });

    it("kan niet afdrukken zolang er niets is geselecteerd", () => {
      expect(buttonWithText("Afdrukken").attributes("disabled")).toBeDefined();
    });

    it("selecteert een onderwerp bij een klik op de rij in plaats van het te openen", async () => {
      await emitFromTable("click:row", new Event("click"), { item: { id: 2 } });
      expect(navigateTo).not.toHaveBeenCalled();
      expect(selectedIds()).toEqual([2]);
    });

    it("bewaart de selectie bij het wisselen van pagina", async () => {
      await select([2, 1]);
      await setRouteQuery({ page: "2" });
      expect(wrapper.text()).toContain("2 geselecteerd");
    });

    it("voegt alle resultaten van de zoekvraag toe aan de selectie", async () => {
      fetchIds.mockResolvedValue({ ids: [1, 2, 7] });
      await select([2, 1]);
      await setRouteQuery({ s: "fiets", cat: "1" });
      await buttonWithText(
        `Alle ${TOTAL_RESULTS} resultaten selecteren`,
      ).trigger("click");
      await flushPromises();
      expect(fetchIds).toHaveBeenCalledWith("/api/issues/search", {
        query: { idsOnly: "1", search: "fiets", cat: "1" },
      });
      expect(selectedIds()).toEqual([2, 1, 7]);
    });

    it("meldt een fout als alle resultaten niet geselecteerd kunnen worden", async () => {
      fetchIds.mockRejectedValue(new Error("offline"));
      await buttonWithText("resultaten selecteren").trigger("click");
      await flushPromises();
      expect(showError).toHaveBeenCalledWith(
        "Resultaten konden niet worden geselecteerd",
      );
    });

    it("gaat naar de afdrukpagina met de knop Afdrukken", async () => {
      await select([2]);
      await buttonWithText("Afdrukken").trigger("click");
      expect(navigateTo).toHaveBeenCalledWith("/lijst/afdrukken");
    });

    it("wist de selectie met Selectie wissen", async () => {
      await select([2, 1]);
      await buttonWithText("Selectie wissen").trigger("click");
      await flushPromises();
      expect(wrapper.text()).toContain("0 geselecteerd");
    });

    it("stopt met Annuleren met selecteren en vergeet de selectie", async () => {
      await select([1]);
      await buttonWithText("Annuleren").trigger("click");
      await flushPromises();
      expect(table().props("showSelect")).toBe(false);
      expect(selectedIds()).toEqual([]);
    });

    it("stopt met selecteren als de gebruiker uitlogt", async () => {
      loggedIn.value = false;
      await flushPromises();
      expect(table().props("showSelect")).toBe(false);
      expect(startButton().exists()).toBe(false);
    });

    describe("de selectie verwijderen", () => {
      /** Selecteert 2, 1 en 7 (dat iemand anders bewerkt) en opent de dialoog. */
      async function openBulkDelete() {
        await select([2, 1, 7]);
        await buttonWithText("Verwijderen").trigger("click");
        await flushPromises();
      }

      async function confirmBulkDelete() {
        await confirmButton(bulkDeleteDialog()).trigger("click");
        await flushPromises();
      }

      it("slaat onderwerpen over die iemand anders bewerkt", async () => {
        await openBulkDelete();
        expect(bulkDeleteDialog().props("open")).toBe(true);
        expect(bulkDeleteDialog().text()).toContain("2 onderwerpen wilt");
        expect(bulkDeleteDialog().text()).toContain("1 onderwerp wordt");
      });

      it("verwijdert de andere onderwerpen en sluit de dialoog", async () => {
        issuesMethods.removeMany.mockResolvedValue({ ids: [2] });
        await openBulkDelete();
        await confirmBulkDelete();
        expect(issuesMethods.removeMany).toHaveBeenCalledWith([2, 1]);
        expect(bulkDeleteDialog().props("open")).toBe(false);
      });

      it("houdt het overgeslagen onderwerp geselecteerd", async () => {
        await openBulkDelete();
        await confirmBulkDelete();
        expect(selectedIds()).toEqual([7]);
      });

      it("meldt een fout als verwijderen mislukt en laat de dialoog open", async () => {
        issuesMethods.removeMany.mockRejectedValue(new Error("offline"));
        await openBulkDelete();
        await confirmBulkDelete();
        expect(showError).toHaveBeenCalledWith(
          "Onderwerpen konden niet worden verwijderd",
        );
        expect(bulkDeleteDialog().props("open")).toBe(true);
      });
    });
  });
});
