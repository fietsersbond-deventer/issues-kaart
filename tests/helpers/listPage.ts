// Gedeelde opzet voor de tests van de lijst (pages/lijst/index.vue).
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
import { afterEach, beforeEach, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent, h, reactive, ref, watch, type Ref } from "vue";
import { vueGlobals } from "./vue";
import { Slot, uiStubs } from "./ui";
import List from "../../app/pages/lijst/index.vue";
import IssueSearchTable from "../../app/components/issue/IssueSearchTable.vue";
import TablePagination from "../../app/components/TablePagination.vue";
import IssueEditDialog from "../../app/components/issue/IssueEditDialog.vue";
import IssueBulkEditDialog from "../../app/components/issue/IssueBulkEditDialog.vue";
import IssueBulkEditSummary from "../../app/components/issue/IssueBulkEditSummary.vue";
import IssueBulkDeleteDialog from "../../app/components/issue/IssueBulkDeleteDialog.vue";
import IssueDeleteDialog from "../../app/components/issue/IssueDeleteDialog.vue";
import IssueInfoDialog from "../../app/components/issue/IssueInfoDialog.vue";
import IssueCommentsDialog from "../../app/components/issue/IssueCommentsDialog.vue";
import IssueSelectionBar from "../../app/components/issue/IssueSelectionBar.vue";
import { useIssueEditAvailability } from "../../app/composables/useIssueEditAvailability";
import { useEditableIssueIds } from "../../app/composables/useEditableIssueIds";
import { useIssueSelection } from "../../app/composables/useIssueSelection";
import { useFilter } from "../../app/composables/useFilter";
import { formatDbTimestamp } from "../../app/utils/formatDbTimestamp";
import { useFilterQuery } from "../../app/composables/useFilterQuery";
import { useListBulkActions } from "../../app/composables/useListBulkActions";
import { useListQuery } from "../../app/composables/useListQuery";
import { useListUrlState } from "../../app/composables/useListUrlState";
import { parseSearchTerms } from "../../shared/utils/parseSearchTerms";

/** Wat per test opnieuw wordt gemaakt. */
export const context = {} as {
  wrapper: VueWrapper;
  listResponse: Ref<{ items: object[]; total: number }>;
  /** De opties waarmee de lijst useFetch aanriep. */
  fetchOptions: { query: Ref<Record<string, unknown>>; watch: unknown[] };
  /** Bootst een bericht van de server na. */
  receiveRealtime: (message: { type: string }) => void;
  /** Bootst een herstelde verbinding na. */
  reconnect: () => void;
};

/** Zo lang wacht de lijst na de laatste toetsaanslag voordat ze zoekt. */
const SEARCH_DEBOUNCE_MS = 300;

export const DEFAULT_PAGE_SIZE = 10;

/** Zonder slug; wordt in de actietests door iemand anders bewerkt. */
export const crossing = {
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
export const parking = {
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
export const TOTAL_RESULTS = 12;

const CATEGORIES = [{ id: 1, name: "Routes", color: "#fff" }];

/**
 * De categorie en tags die de server voor het wijzigen van een selectie geeft.
 * Categorie 99 bestaat niet. Onderwerp 7 bewerkt iemand anders; 8 staat niet in de selectie.
 */
const STORED_ISSUES = [
  { id: 1, category_id: 1, tags: ["bike"] },
  { id: 2, category_id: 99, tags: ["bike", "import"] },
  { id: 7, category_id: 99, tags: ["import"] },
  { id: 8, category_id: 99, tags: ["import"] },
];
export const mobile = ref(false);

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
  CategorySelect: defineComponent({
    name: "CategorySelect",
    props: ["modelValue"],
    emits: ["update:modelValue"],
    template: "<div />",
  }),
  TagSelect: defineComponent({
    name: "TagSelect",
    props: ["modelValue", "label"],
    emits: ["update:modelValue"],
    template: "<div />",
  }),
};

export const route = reactive({
  path: "/lijst",
  query: {} as Record<string, string>,
});

const navigate = ({ query }: { query: Record<string, string> }) => {
  route.query = query;
  return Promise.resolve();
};

export const router = { push: vi.fn(navigate), replace: vi.fn(navigate) };
export const navigateTo = vi.fn();
export const useSeoMeta = vi.fn();
export const ORGANIZATION_NAME = "Fietsersbond Testafdeling";
const wrappers: VueWrapper[] = [];

export const refreshList = vi.fn();
export const showError = vi.fn();
export const loggedIn = ref(true);
export const isConnected = ref(true);

/** Onderwerpen die iemand anders bewerkt, met de naam van die persoon. */
export const lockedBy = reactive(new Map<number, string>());

/** De onderwerpen waarvoor de lijst nu een bewerkslot vasthoudt. */
export const heldLocks = new Set<number>();

export const issuesMethods = {
  get: vi.fn(),
  getUpdatedBy: vi.fn(),
  remove: vi.fn(),
  getCategoriesAndTags: vi.fn(),
  updateMany: vi.fn(),
  removeMany: vi.fn(),
};

/** $fetch, voor het ophalen van alle ids bij "alle resultaten selecteren". */
export const fetchIds = vi.fn();

export const unsubscribe = vi.fn();

/** Zet voor elke test in dit bestand de nepdiensten en twee onderwerpen klaar. */
export function setupListPage() {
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
    vi.stubGlobal("useEditableIssueIds", useEditableIssueIds);
    vi.stubGlobal("storeToRefs", (x: unknown) => x);
    sessionStorage.clear();
    localStorage.clear();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  beforeEach(() => {
    context.listResponse = ref({
      items: [crossing, parking],
      total: TOTAL_RESULTS,
    });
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
    issuesMethods.getCategoriesAndTags
      .mockReset()
      .mockResolvedValue(STORED_ISSUES);
    issuesMethods.updateMany.mockReset().mockResolvedValue({ ids: [] });
    issuesMethods.removeMany.mockReset().mockResolvedValue({ ids: [] });
    fetchIds.mockReset().mockResolvedValue({ ids: [] });
    unsubscribe.mockReset();
  });

  afterEach(() => {
    wrappers.splice(0).forEach((w) => w.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}

function stubListServices() {
  vi.stubGlobal(
    "useFetch",
    vi.fn(async (_url: string, options: typeof context.fetchOptions) => {
      context.fetchOptions = options;
      return {
        data: context.listResponse,
        pending: ref(false),
        refresh: refreshList,
      };
    }),
  );
  vi.stubGlobal("$fetch", fetchIds);
  vi.stubGlobal("useRealtime", () => ({
    onReconnect: (handler: () => void) => {
      context.reconnect = handler;
      return vi.fn();
    },
    subscribe: (listener: (message: { type: string }) => void) => {
      context.receiveRealtime = listener;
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
    categories: ref(CATEGORIES),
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

export async function mountList() {
  stubListServices();
  context.wrapper = mount(
    defineComponent({
      components: { List },
      template: "<Suspense><List /></Suspense>",
    }),
    {
      global: {
        components: {
          IssueSearchTable,
          IssueEditDialog,
          IssueBulkEditDialog,
          IssueBulkEditSummary,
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
  wrappers.push(context.wrapper);
  await flushPromises();
}

export function table() {
  return context.wrapper.getComponent(Table);
}

export function hasButton(label: string) {
  return context.wrapper.find(`button[aria-label="${label}"]`).exists();
}

export async function clickButton(label: string) {
  await context.wrapper.get(`button[aria-label="${label}"]`).trigger("click");
  await flushPromises();
}

/** De eerste knop waarvan de tekst `text` bevat. */
export function buttonWithText(text: string) {
  return context.wrapper
    .findAll("button")
    .find((b) => b.text().includes(text))!;
}

/** De querystring die de lijst nu naar de zoek-API stuurt. */
export function requestedQuery() {
  return context.fetchOptions.query.value;
}

export async function setRouteQuery(query: Record<string, string>) {
  route.query = query;
  await flushPromises();
}

export async function emitFromTable(event: string, ...args: unknown[]) {
  table().vm.$emit(event, ...args);
  await flushPromises();
}

export async function typeSearch(text: string) {
  await context.wrapper.get("input").setValue(text);
  await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
  await flushPromises();
}

export function singleDeleteDialog() {
  return context.wrapper.getComponent(IssueDeleteDialog);
}

/** De dialoog voor het wijzigen van een selectie. */
export function bulkEditDialog() {
  return context.wrapper.getComponent(IssueBulkEditDialog);
}

/** De dialoog voor het verwijderen van een selectie. */
export function bulkDeleteDialog() {
  return context.wrapper.getComponent(IssueBulkDeleteDialog);
}

export function confirmButton(dialog: VueWrapper) {
  return dialog.findAll("button").find((b) => b.text() === "Verwijderen")!;
}
