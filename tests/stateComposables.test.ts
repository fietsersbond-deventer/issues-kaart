// @vitest-environment jsdom
//
// Tests voor composables en stores die gedeelde toestand bijhouden: de
// bewerkmodus, rollen, de snackbar, tag- en categoriefilters in de URL, de link
// naar de lijst, de gefilterde onderwerpen, de paginatitel, de selectie in de
// lijst en de printinstellingen.
//
// Echt zijn Vue, Pinia, VueUse (session- en localStorage van jsdom) en de
// composables zelf. Nep zijn de Nuxt-functies:
// - useUserSession: een ingelogde beheerder (id 1, rol admin), per test aan te passen;
// - useState: een gewone ref per sleutel (uit vueGlobals);
// - useRoute/useRouter: een reactieve route; `push` zet alleen de nieuwe query;
// - useIssues, useCategories, useTagFilters, useCategoryFilters: vaste refs
//   waar dat in de test staat;
// - useHead: onthoudt alleen waarmee het werd aangeroepen.
//
// useSnackbar, useTitle en de Pinia-stores roepen bij het laden van hun module
// al `ref` of `defineStore` aan. Die worden daarom pas geïmporteerd nadat
// vueGlobals die functies globaal heeft gemaakt.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, reactive, ref } from "vue";
import { vueGlobals, withSetup } from "./helpers/vue";
import { useIsEditing } from "../app/composables/useIsEditing";
import { useRoles } from "../app/composables/useRoles";
import { useResetFilters } from "../app/composables/useResetFilters";
import { useFilterQuery } from "../app/composables/useFilterQuery";
import { useListQuery } from "../app/composables/useListQuery";
import { useSelectedIssues } from "../app/composables/useSelectedIssues";
import { useIssueSelection } from "../app/composables/useIssueSelection";
import { usePrintColumns } from "../app/composables/usePrintColumns";
import { usePrintOrientation } from "../app/composables/usePrintOrientation";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const ADMIN = { id: 1, role: "admin" };
const USER = { id: 2, role: "user" };
const SUPERADMIN = { id: 3, role: "superadmin" };

const auth = {
  token: ref("Bearer token"),
  loggedIn: ref(true),
  user: ref<{ id: number; role: string } | null>(ADMIN),
};

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let scope: ReturnType<typeof effectScope>;
/** Opruimstappen na elke test: componenten unmounten, stores opheffen. */
const cleanups: Array<() => void> = [];

beforeEach(() => {
  vueGlobals();
  scope = effectScope();
  vi.stubGlobal("useUserSession", () => auth);
  auth.loggedIn.value = true;
  auth.user.value = ADMIN;
});
afterEach(() => {
  scope.stop();
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.unstubAllGlobals();
});

type Query = Record<string, unknown>;

/** Een reactieve route; router.push vervangt alleen de query. */
function stubRoute(query: Query) {
  const route = reactive({ path: "/kaart", query });
  vi.stubGlobal("useRoute", () => route);
  vi.stubGlobal("useRouter", () => ({
    push: async ({ query }: { query: Query }) => {
      route.query = query;
    },
  }));
  return route;
}

/** Draait een composable in een gemount component, na `onMounted`. */
async function mountComposable<T>(composable: () => T) {
  const { value, wrapper } = withSetup(composable);
  cleanups.push(() => wrapper.unmount());
  await nextTick();
  return { value, wrapper };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("bewerkmodus", () => {
  it("setEditing zet de bewerkmodus aan", () => {
    const state = scope.run(useIsEditing)!;
    state.setEditing(true);
    expect(state.isEditing.value).toBe(true);
  });

  it("toggleEditing zet een aanstaande bewerkmodus uit", () => {
    const state = scope.run(useIsEditing)!;
    state.setEditing(true);
    state.toggleEditing();
    expect(state.isEditing.value).toBe(false);
  });

  it("gaat uit als de inlogstatus verandert", async () => {
    const state = scope.run(useIsEditing)!;
    state.setEditing(true);

    auth.loggedIn.value = false;
    await nextTick();

    expect(state.isEditing.value).toBe(false);
  });
});

describe("rollen", () => {
  it("herkent een ingelogde beheerder", () => {
    const roles = useRoles();
    expect(roles.isAdmin.value).toBe(true);
    expect(roles.hasRole("admin")).toBe(true);
  });

  it("volgt de ingelogde gebruiker: een gewone gebruiker is geen beheerder", () => {
    const roles = useRoles();
    auth.user.value = USER;
    expect(roles.isAdmin.value).toBe(false);
    expect(roles.hasRole("admin")).toBe(false);
  });

  it("herkent een superadmin, die ook beheerder is", () => {
    const roles = useRoles();
    auth.user.value = SUPERADMIN;
    expect(roles.isAdmin.value).toBe(true);
    expect(roles.isSuperadmin.value).toBe(true);
  });

  it("ziet een admin niet als superadmin", () => {
    expect(useRoles().isSuperadmin.value).toBe(false);
  });

  it.each([
    { user: ADMIN, roles: ["admin", "user"] },
    { user: SUPERADMIN, roles: ["superadmin", "admin", "user"] },
  ])("laat een $user.role de rollen $roles toekennen", ({ user, roles }) => {
    auth.user.value = user;
    expect(
      useRoles()
        .getAssignableRoles()
        .map((role) => role.name),
    ).toEqual(roles);
  });

  it("heeft geen rol zonder ingelogde gebruiker", () => {
    auth.user.value = null;
    expect(useRoles().currentRole.value).toBeNull();
  });

  it("geeft de gegevens van een rol", () => {
    expect(useRoles().getRoleInfo("user")).toMatchObject({ name: "user" });
  });

  it("de rollenlijst kan niet van buitenaf worden gewijzigd", () => {
    const roles = useRoles();
    roles.getAssignableRoles().pop();
    expect(roles.getAssignableRoles()).toHaveLength(2);
  });
});

describe("snackbar", () => {
  /** Een melding met timeout -1 blijft staan tot hij wordt gesloten. */
  const PERSISTENT = -1;
  const DEFAULT_TIMEOUT = 4000;

  async function snackbars() {
    const { useSnackbar } = await import("../app/composables/useSnackbar");
    const sender = useSnackbar();
    // De toestand is gedeeld; begin elke test met een verborgen, kleurloze melding.
    sender.snackbar.value = { show: false, text: "" };
    return { sender, receiver: useSnackbar() };
  }

  it("toont een melding aan alle gebruikers van de snackbar, groen en tijdelijk", async () => {
    const { sender, receiver } = await snackbars();
    sender.showMessage("Saved");
    expect(receiver.snackbar.value).toEqual({
      show: true,
      text: "Saved",
      color: "success",
      timeout: DEFAULT_TIMEOUT,
    });
  });

  it("laat een blijvende melding staan", async () => {
    const { sender, receiver } = await snackbars();
    sender.showPersistent("Offline");
    expect(receiver.snackbar.value.timeout).toBe(PERSISTENT);
  });

  it("verbergt de melding", async () => {
    const { sender, receiver } = await snackbars();
    sender.showMessage("Saved");
    sender.hide();
    expect(receiver.snackbar.value.show).toBe(false);
  });

  // Elke soort melding heeft een eigen kleur.
  it.each([
    { action: "showSuccess", color: "success" },
    { action: "showError", color: "error" },
  ] as const)(
    "$action toont een melding in de kleur $color",
    async ({ action, color }) => {
      const { sender, receiver } = await snackbars();
      sender[action]("Tekst");
      expect(receiver.snackbar.value.color).toBe(color);
    },
  );
});

describe("tagfilter", () => {
  async function tagFilters(
    query: Query = { tag: "bike,bike+safe", cat: "1" },
  ) {
    const route = stubRoute(query);
    const { useTagFilters } = await import("../app/composables/useTagFilter");
    const tags = useTagFilters();
    cleanups.push(() => tags.$dispose());
    return { route, tags };
  }

  it("leest de tags uit de URL, gescheiden door komma of plus, zonder dubbele", async () => {
    const { tags } = await tagFilters({ tag: "bike,bike+safe" });
    expect(tags.selectedTags).toEqual(["bike", "safe"]);
  });

  it("negeert een tag-parameter die geen tekst is", async () => {
    const { tags } = await tagFilters({ tag: ["invalid"] });
    expect(tags.selectedTags).toEqual([]);
  });

  it("volgt een gewijzigde tag-parameter in de URL", async () => {
    const { route, tags } = await tagFilters({ tag: "bike" });
    route.query.tag = "safe";
    await nextTick();
    expect(tags.selectedTags).toEqual(["safe"]);
  });

  it("een gekozen tag aanklikken haalt hem uit de selectie en de URL", async () => {
    const { route, tags } = await tagFilters({ tag: "bike+safe" });
    await tags.toggleTag("safe");
    expect(tags.hasTag("safe")).toBe(false);
    expect(route.query.tag).toBe("bike");
  });

  it("een nieuwe tag aanklikken zet hem alfabetisch in de URL", async () => {
    const { route, tags } = await tagFilters({ tag: "bike+safe" });
    await tags.toggleTag("new");
    expect(route.query.tag).toBe("bike+new+safe");
  });

  it("setTag kiest alleen die ene tag en laat andere parameters staan", async () => {
    const { route, tags } = await tagFilters({ tag: "bike+safe", cat: "1" });
    await tags.setTag("only");
    expect(route.query).toEqual({ tag: "only", cat: "1" });
  });

  it("clearTags haalt alleen het tagfilter uit de URL", async () => {
    const { route, tags } = await tagFilters({ tag: "bike+safe", cat: "1" });
    await tags.clearTags();
    expect(route.query).toEqual({ cat: "1" });
  });
});

describe("categoriefilter", () => {
  // Categorie 3 bestaat, maar geen onderwerp gebruikt hem. Eén onderwerp heeft
  // geen categorie.
  const categories = ref([{ id: 1 }, { id: 2 }, { id: 3 }]);
  const issues = ref([{ legend_id: 1 }, { legend_id: 2 }, { legend_id: null }]);

  async function categoryFilters(query: Query = { tag: "bike" }) {
    const route = stubRoute(query);
    vi.stubGlobal("storeToRefs", (value: unknown) => value);
    vi.stubGlobal("useCategories", () => ({ categories }));
    vi.stubGlobal("useIssues", () => ({ issues }));
    const { useCategoryFilters } =
      await import("../app/composables/useCategoryFilters");
    const filters = useCategoryFilters();
    cleanups.push(() => filters.$dispose());
    return { route, filters };
  }

  it("biedt alleen categorieën aan die onderwerpen gebruiken", async () => {
    const { filters } = await categoryFilters();
    expect(filters.usedCategories).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it("toont zonder filter in de URL alle categorieën", async () => {
    const { filters } = await categoryFilters();
    expect(filters.isShowingAllCategories).toBe(true);
  });

  it("de eerste klik op een categorie toont alleen die categorie", async () => {
    const { route, filters } = await categoryFilters({ tag: "bike" });
    await filters.toggleCategoryVisibility(1);
    expect(route.query).toEqual({ cat: "1", tag: "bike" });
    expect(filters.isCategoryVisible(1)).toBe(true);
    expect(filters.isCategoryVisible(2)).toBe(false);
  });

  it("de laatste zichtbare categorie wegklikken toont weer alles", async () => {
    const { filters } = await categoryFilters({ cat: "1" });
    await filters.toggleCategoryVisibility(1);
    expect(filters.isShowingAllCategories).toBe(true);
  });

  it("negeert onbekende en ongeldige ids in de URL", async () => {
    const { filters } = await categoryFilters({ cat: "1,999,not-a-number" });
    expect([...filters.visibleCategoryIds]).toEqual([1]);
  });

  it("haalt het filter uit de URL als alle gebruikte categorieën gekozen zijn", async () => {
    const { route, filters } = await categoryFilters({ cat: "1" });
    await filters.toggleCategoryVisibility(2);
    expect(route.query.cat).toBeUndefined();
  });

  it("showAllCategories maakt alle categorieën weer zichtbaar", async () => {
    const { route, filters } = await categoryFilters({ cat: "1" });
    await filters.showAllCategories();
    expect(route.query.cat).toBeUndefined();
    expect(filters.isCategoryVisible(2)).toBe(true);
  });
});

describe("filters wissen", () => {
  it("haalt categorie- en tagfilter in één navigatiestap weg en laat de zoekterm staan", async () => {
    const push = vi.fn();
    vi.stubGlobal("useRoute", () => ({
      query: { cat: "1,2", tag: "bike", s: "crossing" },
    }));
    vi.stubGlobal("useRouter", () => ({ push }));

    await useResetFilters()();

    expect(push).toHaveBeenCalledExactlyOnceWith({ query: { s: "crossing" } });
  });
});

describe("link naar de lijst", () => {
  const LAST_LIST_QUERY = {
    s: "crossing",
    page: "3",
    pageSize: "25",
    cat: "1",
  };

  function listLink() {
    const route = stubRoute({});
    vi.stubGlobal("useFilterQuery", useFilterQuery);
    return { route, ...scope.run(() => useListQuery())! };
  }

  it("is leeg zolang de lijst nog geen zoekopdracht heeft onthouden", () => {
    expect(listLink().listQuery.value).toEqual({});
  });

  it("bevat zoekterm, pagina en paginagrootte zolang de filters gelijk zijn", () => {
    const { route, listQuery, rememberListQuery } = listLink();
    // Onbekende parameters en lege waarden worden niet onthouden.
    rememberListQuery({ ...LAST_LIST_QUERY, other: "x", tag: "" });
    route.query = { cat: "1" };
    expect(listQuery.value).toEqual(LAST_LIST_QUERY);
  });

  it("laat de pagina weg als de filters veranderd zijn, omdat die misschien niet meer bestaat", () => {
    const { route, listQuery, rememberListQuery } = listLink();
    rememberListQuery(LAST_LIST_QUERY);
    route.query = { cat: "2", tag: "bike" };
    expect(listQuery.value).toEqual({
      s: "crossing",
      pageSize: "25",
      cat: "2",
      tag: "bike",
    });
  });
});

describe("gefilterde onderwerpen", () => {
  // Onderwerp 1 (categorie 1) heeft de tags bike en safe, onderwerp 2
  // (categorie 2) alleen bike.
  const ISSUES = [
    { id: 1, legend_id: 1, tags: ["bike", "safe"] },
    { id: 2, legend_id: 2, tags: ["bike"] },
  ];
  const issues = ref(ISSUES);
  const selectedTags = ref<string[]>([]);
  const visibleCategoryIds = ref(new Set([1, 2]));
  const isShowingAllCategories = ref(true);

  beforeEach(() => {
    issues.value = ISSUES;
    selectedTags.value = [];
    visibleCategoryIds.value = new Set([1, 2]);
    isShowingAllCategories.value = true;
    vi.stubGlobal("storeToRefs", (value: unknown) => value);
    vi.stubGlobal("useIssues", () => ({ issues }));
    vi.stubGlobal("useTagFilters", () => ({ selectedTags }));
    vi.stubGlobal("useCategoryFilters", () => ({
      visibleCategoryIds,
      isShowingAllCategories,
    }));
  });

  function selectedIds() {
    return useSelectedIssues().selectedIssues.value.map((issue) => issue.id);
  }

  function showOnlyCategory(id: number) {
    isShowingAllCategories.value = false;
    visibleCategoryIds.value = new Set([id]);
  }

  it("zijn zonder filters alle onderwerpen", () => {
    expect(selectedIds()).toEqual([1, 2]);
  });

  it("hebben alle gekozen tags", () => {
    selectedTags.value = ["bike", "safe"];
    expect(selectedIds()).toEqual([1]);
  });

  it("vallen in een zichtbare categorie", () => {
    showOnlyCategory(2);
    expect(selectedIds()).toEqual([2]);
  });

  it("moeten aan tag- én categoriefilter voldoen", () => {
    selectedTags.value = ["bike", "safe"];
    showOnlyCategory(2);
    expect(selectedIds()).toEqual([]);
  });

  it("zijn leeg als er geen onderwerpen zijn", () => {
    issues.value = [];
    expect(selectedIds()).toEqual([]);
  });
});

describe("paginatitel", () => {
  async function setTitle(initial: string) {
    const head = vi.fn();
    vi.stubGlobal("useHead", head);
    vi.stubGlobal("useRuntimeConfig", () => ({
      public: { organization: { name: "Test Organization" } },
    }));
    const { useTitle } = await import("../app/composables/useTitle");
    const title = ref(initial);
    const { currentTitle } = scope.run(() => useTitle(title))!;
    return { head, title, currentTitle };
  }

  it("zet de titel met de organisatienaam erachter", async () => {
    const { head, title } = await setTitle("Map");
    expect(head).toHaveBeenCalledWith({
      title,
      titleTemplate: "%s - Test Organization",
    });
  });

  it("volgt een gewijzigde titel", async () => {
    const { title, currentTitle } = await setTitle("Map");
    title.value = "Issue";
    await nextTick();
    expect(currentTitle.value).toBe("Issue");
  });

  it("behoudt de laatste niet-lege titel als de titel leeg wordt", async () => {
    const { title, currentTitle } = await setTitle("Issue");
    title.value = "";
    await nextTick();
    expect(currentTitle.value).toBe("Issue");
  });
});

describe("selectie van onderwerpen in de lijst", () => {
  const STORAGE_KEY = "issue-selected-ids";

  beforeEach(() => sessionStorage.clear());

  /** Een selectie in selectiemodus met de onderwerpen 3 en 2 gekozen. */
  async function selectionWith3And2() {
    const { value: selection, wrapper } =
      await mountComposable(useIssueSelection);
    selection.startSelecting();
    selection.addSelected([3, 2]);
    await nextTick();
    return { selection, wrapper };
  }

  it("staat bij de start niet in selectiemodus", async () => {
    const { value: selection } = await mountComposable(useIssueSelection);
    expect(selection.isSelecting.value).toBe(false);
  });

  it("een onderwerp aanklikken voegt het toe; nog eens klikken haalt het weg", async () => {
    const { value: selection } = await mountComposable(useIssueSelection);
    selection.toggleSelected(3);
    selection.toggleSelected(1);
    selection.toggleSelected(3);
    expect(selection.selectedIds.value).toEqual([1]);
  });

  it("addSelected voegt alleen nieuwe onderwerpen toe, achteraan", async () => {
    const { value: selection } = await mountComposable(useIssueSelection);
    selection.toggleSelected(3);
    selection.addSelected([1, 3, 2]);
    expect(selection.selectedIds.value).toEqual([3, 1, 2]);
  });

  it("bewaart de selectie in sessionStorage", async () => {
    await selectionWith3And2();
    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY)!)).toEqual([3, 2]);
  });

  it("een volgend component (bv. de printpagina) ziet dezelfde selectie", async () => {
    const { wrapper } = await selectionWith3And2();
    wrapper.unmount();

    const { value: printPage } = await mountComposable(useIssueSelection);

    expect(printPage.isSelecting.value).toBe(true);
    expect(printPage.selectedIds.value).toEqual([3, 2]);
  });

  it("removeSelected haalt onderwerpen weg en negeert onbekende", async () => {
    const { selection } = await selectionWith3And2();
    selection.removeSelected([3, 9]);
    expect(selection.selectedIds.value).toEqual([2]);
  });

  it("clearSelected maakt de selectie leeg", async () => {
    const { selection } = await selectionWith3And2();
    selection.clearSelected();
    expect(selection.selectedIds.value).toEqual([]);
  });

  it("stopSelecting verlaat de selectiemodus en wist de selectie", async () => {
    const { selection } = await selectionWith3And2();
    selection.stopSelecting();
    await nextTick();
    expect(selection.isSelecting.value).toBe(false);
    expect(selection.selectedIds.value).toEqual([]);
  });
});

describe("printkolommen", () => {
  const STORAGE_KEY = "print-columns";

  beforeEach(() => localStorage.clear());

  it("zijn standaard foto, titel en QR-code", async () => {
    const { value: print } = await mountComposable(usePrintColumns);
    expect(print.columns.value).toEqual(["image", "title", "qr"]);
  });

  it("staan altijd in printvolgorde, ongeacht de volgorde van kiezen", async () => {
    const { value: print } = await mountComposable(usePrintColumns);
    print.columns.value = ["notes", "id", "title"];
    expect(print.columns.value).toEqual(["id", "title", "notes"]);
  });

  it("isVisible zegt of een kolom geprint wordt", async () => {
    const { value: print } = await mountComposable(usePrintColumns);
    print.columns.value = ["notes"];
    expect(print.isVisible("notes")).toBe(true);
    expect(print.isVisible("image")).toBe(false);
  });

  it("worden gelezen uit localStorage, zonder onbekende kolommen", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(["map", "unknown"]));
    const { value: print } = await mountComposable(usePrintColumns);
    expect(print.columns.value).toEqual(["map"]);
  });

  it("zetten de oude kolom categorie en tags om naar beide keuzes", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(["categories", "qr"]));
    const { value: print } = await mountComposable(usePrintColumns);
    expect(print.columns.value).toEqual(["category", "tags", "qr"]);
  });
});

describe("printrichting", () => {
  const STORAGE_KEY = "print-orientation";

  beforeEach(() => localStorage.clear());

  it("is standaard liggend", async () => {
    const { value: print } = await mountComposable(usePrintOrientation);
    expect(print.orientation.value).toBe("landscape");
  });

  it("bewaart de gekozen richting in localStorage", async () => {
    const { value: print } = await mountComposable(usePrintOrientation);
    print.orientation.value = "portrait";
    await nextTick();
    expect(localStorage.getItem(STORAGE_KEY)).toBe("portrait");
  });

  it("valt terug op liggend bij een onbekende opgeslagen waarde", async () => {
    localStorage.setItem(STORAGE_KEY, "sideways");
    const { value: print } = await mountComposable(usePrintOrientation);
    expect(print.orientation.value).toBe("landscape");
  });
});
