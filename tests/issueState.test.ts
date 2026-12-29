// @vitest-environment jsdom
//
// Tests voor de store met alle onderwerpen op de kaart (useIssues) en voor de
// meldingen bij wijzigingen door jezelf of anderen (useIssueNotifications).
//
// Echt zijn Vue, Pinia, VueUse (de throttle, met nep-timers) en beide
// composables. Nep zijn de Nuxt-functies en andere stores:
// - useFetch: vaste `data` en `status`; `refresh` onthoudt alleen de aanroep;
// - useRealtime: bewaart de luisteraar en de herverbindingshandler, zodat de
//   test serverberichten en een herverbinding kan nabootsen;
// - useCategories, useTagsApi: vaste refs en refresh-functies;
// - useSelectedIssue, useIsEditing: het geselecteerde onderwerp en de
//   bewerkmodus als refs;
// - useSnackbar, useUserSession: alleen bij de meldingen; ingelogd als gebruiker 1.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import type { AnyWebSocketMessage } from "../shared/types/WebSocketMessages";
import { isNewIssue } from "../shared/types/Issue";
import { vueGlobals, withSetup } from "./helpers/vue";
import { useIssues } from "../app/composables/useIssues";
import { useIssueNotifications } from "../app/composables/useIssueNotifications";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const geometry = { type: "Point", coordinates: [6, 52] };
/** De store neemt het geselecteerde onderwerp hoogstens elke 100 ms over. */
const AFTER_THROTTLE_MS = 101;

/** Een onderwerp zoals de server het stuurt: de geometrie als JSON-tekst. */
function issueRecord(id: number, title = `Onderwerp ${id}`) {
  return { id, title, geometry: JSON.stringify(geometry), tags: [] };
}

/** Een onderwerp zoals het in de store staat. */
function storedIssue(id: number, title = `Onderwerp ${id}`) {
  return { id, title, geometry, tags: [] };
}

// ---------------------------------------------------------------------------
// Nep-Nuxt
// ---------------------------------------------------------------------------

let receive: (message: AnyWebSocketMessage) => void;
let reconnect: () => void = () => {};
const data = ref<unknown[] | null>([]);
const status = ref("pending");
const categories = ref<unknown[]>([]);
const tags = ref<unknown[]>([]);
const selected = ref<unknown>(null);
const isEditing = ref(false);
const refresh = vi.fn();
const refreshCategories = vi.fn();
const refreshTagList = vi.fn();
const unsubscribe = vi.fn();

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

/** Opruimstappen na elke test: componenten unmounten, stores opheffen. */
const cleanups: Array<() => void> = [];

beforeEach(() => {
  vueGlobals();
  vi.useFakeTimers();
  vi.clearAllMocks();
  isEditing.value = false;
  data.value = [];
  categories.value = [];
  tags.value = [];
  selected.value = null;
  status.value = "pending";
  refreshCategories.mockResolvedValue(undefined);
  refreshTagList.mockResolvedValue(undefined);
  vi.stubGlobal("storeToRefs", (value: unknown) => value);
  vi.stubGlobal("useCategories", () => ({
    categories,
    getCategory: (id?: number) =>
      categories.value.find((category) => category.id === id),
    refresh: refreshCategories,
  }));
  vi.stubGlobal("useTagsApi", () => ({ tags, refreshTags: refreshTagList }));
  vi.stubGlobal("useSelectedIssue", () => ({ issue: selected }));
  vi.stubGlobal("useIsEditing", () => ({ isEditing }));
  vi.stubGlobal("useFetch", () => ({ data, status, refresh }));
  vi.stubGlobal("useIssuesMethods", () => ({ create: vi.fn() }));
  vi.stubGlobal("isNewIssue", isNewIssue);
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
});
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Maakt de store in een component; beide worden na de test opgeruimd. */
function mountIssues() {
  const { value: store, wrapper } = withSetup(() => useIssues());
  cleanups.push(() => wrapper.unmount());
  cleanups.push(() => store.$dispose());
  return { store, wrapper };
}

function issuesStore() {
  return mountIssues().store;
}

function receiveFromServer(type: string, payload: unknown) {
  receive({ type, payload } as AnyWebSocketMessage);
}

/** Selecteert een onderwerp en wacht tot de store het heeft overgenomen. */
async function select(issue: unknown) {
  selected.value = issue;
  await nextTick();
  await vi.advanceTimersByTimeAsync(AFTER_THROTTLE_MS);
}

function ids(store: ReturnType<typeof useIssues>) {
  return store.issues.map((issue) => issue.id);
}

function titles(store: ReturnType<typeof useIssues>) {
  return store.issues.map((issue) => issue.title);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("onderwerpen laden", () => {
  it("zet de geometrie van opgehaalde onderwerpen om van tekst naar object", () => {
    data.value = [issueRecord(1)];
    expect(issuesStore().issues[0]!.geometry).toEqual(geometry);
  });

  it("neemt opgehaalde onderwerpen direct over, zodat SSR geen lege store ziet", () => {
    const store = issuesStore();
    data.value = [storedIssue(1)];
    expect(store.issues).toEqual([storedIssue(1)]);
  });

  it("is pas geladen als het ophalen gelukt is", async () => {
    const store = issuesStore();
    expect(store.isLoaded).toBe(false);

    status.value = "success";
    await nextTick();

    expect(store.isLoaded).toBe(true);
  });

  it("voegt de categorie toe zodra de categorieën binnen zijn", async () => {
    data.value = [{ ...issueRecord(1), category_id: 2 }];
    const store = issuesStore();

    categories.value = [{ id: 2, name: "Routes" }];
    await nextTick();

    expect(store.issues[0]!.category).toMatchObject({ name: "Routes" });
  });

  it("is leeg als de opgehaalde gegevens verdwijnen", async () => {
    data.value = [issueRecord(1)];
    const store = issuesStore();

    data.value = null;
    await nextTick();

    expect(store.issues).toEqual([]);
  });

  it("load wacht tot de onderwerpen geladen zijn", async () => {
    const store = issuesStore();
    refresh.mockImplementationOnce(async () => {
      data.value = [storedIssue(1)];
    });

    await store.load();

    expect(store.issues).toEqual([storedIssue(1)]);
  });

  it("refresh laadt de onderwerpen opnieuw", () => {
    issuesStore().refresh();
    expect(refresh).toHaveBeenCalled();
  });

  it("laadt de onderwerpen opnieuw als de tags veranderen", async () => {
    issuesStore();
    tags.value = [{ tag: "new" }];
    await nextTick();
    expect(refresh).toHaveBeenCalled();
  });
});

describe("berichten van de server", () => {
  it("voegt een nieuw onderwerp toe", () => {
    const store = issuesStore();
    receiveFromServer("issue-created", issueRecord(1));
    expect(store.issues).toEqual([storedIssue(1)]);
  });

  it("voegt een onderwerp dat twee keer als nieuw binnenkomt één keer toe", () => {
    const store = issuesStore();
    receiveFromServer("issue-created", issueRecord(1));
    receiveFromServer("issue-created", issueRecord(1));
    expect(ids(store)).toEqual([1]);
  });

  it("vervangt een gewijzigd onderwerp", () => {
    const store = issuesStore();
    receiveFromServer("issue-created", issueRecord(1, "One"));
    receiveFromServer("issue-modified", issueRecord(1, "Updated"));
    expect(titles(store)).toEqual(["Updated"]);
  });

  it("voegt een gewijzigd onderwerp toe dat nog niet bekend was", () => {
    const store = issuesStore();
    receiveFromServer("issue-modified", issueRecord(2, "Two"));
    expect(titles(store)).toEqual(["Two"]);
  });

  it("verwijdert een onderwerp", () => {
    data.value = [storedIssue(1), storedIssue(2)];
    const store = issuesStore();
    receiveFromServer("issue-deleted", { id: 1 });
    expect(ids(store)).toEqual([2]);
  });

  it("verwijdert meerdere onderwerpen tegelijk en negeert onbekende ids", () => {
    data.value = [storedIssue(2), storedIssue(3)];
    const store = issuesStore();
    receiveFromServer("issues-deleted", {
      ids: [2, 9],
      deletedBy: "Me",
      deletedByUserId: 1,
    });
    expect(ids(store)).toEqual([3]);
  });

  it("laadt na een import eerst categorieën en tags, daarna de onderwerpen", async () => {
    issuesStore();
    receiveFromServer("issues-imported", {
      count: 3,
      createdBy: "Me",
      createdByUserId: 1,
    });

    expect(refreshCategories).toHaveBeenCalled();
    expect(refreshTagList).toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("laadt na herverbinden de onderwerpen opnieuw", () => {
    issuesStore();
    reconnect();
    expect(refresh).toHaveBeenCalled();
  });
});

describe("het geselecteerde onderwerp in de store", () => {
  const draft = { title: "Draft", tags: [], description: "text" };

  it("toont een nieuw concept als voorvertoning", async () => {
    const store = issuesStore();
    await select(draft);
    expect(titles(store)).toEqual(["Draft"]);
  });

  it("vervangt de voorvertoning als het concept verandert", async () => {
    const store = issuesStore();
    await select(draft);
    await select({ ...draft, title: "Changed" });
    expect(titles(store)).toEqual(["Changed"]);
  });

  it("voegt een opgeslagen onderwerp toe dat nog niet in de store stond", async () => {
    const store = issuesStore();
    await select(draft);
    await select(storedIssue(1, "Saved"));
    expect(titles(store)).toEqual(["Draft", "Saved"]);
  });

  it("toont de wijzigingen aan een opgeslagen onderwerp", async () => {
    data.value = [storedIssue(1, "Saved")];
    const store = issuesStore();
    await select(storedIssue(1, "Edited"));
    expect(titles(store)).toEqual(["Edited"]);
  });

  it("haalt alleen het concept weg als niets meer geselecteerd is", async () => {
    data.value = [storedIssue(1, "Saved")];
    const store = issuesStore();
    await select(draft);
    await select(null);
    expect(titles(store)).toEqual(["Saved"]);
  });
});

describe("levensduur van de store", () => {
  it("blijft berichten verwerken als de pagina die hem maakte sluit", () => {
    // Bijvoorbeeld als een beheerder de kaart verlaat om te importeren.
    const { store, wrapper } = mountIssues();
    wrapper.unmount();

    receiveFromServer("issue-created", issueRecord(3));

    expect(unsubscribe).not.toHaveBeenCalled();
    expect(ids(store)).toContain(3);
  });

  it("stopt met luisteren als de store wordt opgeheven", () => {
    issuesStore().$dispose();
    expect(unsubscribe).toHaveBeenCalled();
  });
});

// Tijdens het bewerken laadt een herverbinding de opgeslagen onderwerpen
// opnieuw. Voor een nieuw concept (zonder id) en een opgeslagen onderwerp.
describe.each([
  { kind: "nieuw concept", id: undefined },
  { kind: "opgeslagen onderwerp", id: 1 },
])("herverbinden tijdens het bewerken van een $kind", ({ id }) => {
  const localDraft = {
    ...(id === undefined ? {} : { id }),
    title: "Local draft",
    description: "",
    geometry: { type: "Point", coordinates: [7, 53] },
    tags: [],
  };

  /** Bewerkt het concept en herverbindt; de server heeft onderwerp 2 erbij. */
  async function editAndReconnect() {
    data.value = [storedIssue(1, "Saved")];
    const store = issuesStore();
    isEditing.value = true;
    await select(localDraft);
    refresh.mockImplementationOnce(() => {
      data.value = [storedIssue(1, "Saved"), storedIssue(2, "Remote update")];
    });
    reconnect();
    await nextTick();
    await vi.advanceTimersByTimeAsync(AFTER_THROTTLE_MS);
    return store;
  }

  it("behoudt de lokale versie, één keer", async () => {
    const store = await editAndReconnect();
    expect(store.issues.filter((issue) => issue.id === id)).toEqual([
      localDraft,
    ]);
  });

  it("neemt wijzigingen van anderen over", async () => {
    const store = await editAndReconnect();
    expect(store.issues.find((issue) => issue.id === 2)?.title).toBe(
      "Remote update",
    );
  });

  it("toont na het bewerken weer alleen de opgeslagen versie", async () => {
    const store = await editAndReconnect();

    isEditing.value = false;
    data.value = [storedIssue(1, "Latest saved")];
    await nextTick();

    expect(store.issues).toEqual([storedIssue(1, "Latest saved")]);
  });
});

describe("meldingen bij wijzigingen", () => {
  const ME = 1;
  const OTHER = 2;
  const showMessage = vi.fn();
  const showPersistent = vi.fn();
  const loggedIn = ref(true);

  beforeEach(() => {
    loggedIn.value = true;
    vi.stubGlobal("useSnackbar", () => ({ showMessage, showPersistent }));
    vi.stubGlobal("useUserSession", () => ({
      loggedIn,
      user: ref({ id: ME }),
    }));
    const { wrapper } = withSetup(useIssueNotifications);
    cleanups.push(() => wrapper.unmount());
  });

  // Per soort wijziging: wie het deed staat in `userField` en `nameField`.
  // Een eigen wijziging krijgt een korte bevestiging, die van een ander een
  // blijvende melding met de naam.
  const changes = [
    {
      type: "issue-created",
      userField: "createdByUserId",
      nameField: "createdBy",
      ownText: "Onderwerp aangemaakt",
      otherText: 'Onderwerp "Issue" aangemaakt door Other',
    },
    {
      type: "issue-modified",
      userField: "modifiedByUserId",
      nameField: "modifiedBy",
      ownText: "Opgeslagen",
      otherText: 'Onderwerp "Issue" gewijzigd door Other',
    },
    {
      type: "issue-deleted",
      userField: "deletedByUserId",
      nameField: "deletedBy",
      ownText: "Verwijderd",
      otherText: 'Onderwerp "Issue" verwijderd door Other',
    },
  ];

  it.each(changes)(
    "bevestigt een eigen $type kort met '$ownText'",
    ({ type, userField, nameField, ownText }) => {
      receiveFromServer(type, {
        id: 1,
        title: "Issue",
        [userField]: ME,
        [nameField]: "Me",
      });
      expect(showMessage).toHaveBeenCalledExactlyOnceWith(ownText);
    },
  );

  it.each(changes)(
    "meldt $type door een ander blijvend met diens naam",
    ({ type, userField, nameField, otherText }) => {
      receiveFromServer(type, {
        id: 1,
        title: "Issue",
        [userField]: OTHER,
        [nameField]: "Other",
      });
      expect(showPersistent).toHaveBeenCalledExactlyOnceWith(otherText, "info");
    },
  );

  it("meldt een eigen import niet, want de importeur ziet de resultaatpagina", () => {
    receiveFromServer("issues-imported", {
      count: 3,
      createdBy: "Me",
      createdByUserId: ME,
    });
    expect(showMessage).not.toHaveBeenCalled();
    expect(showPersistent).not.toHaveBeenCalled();
  });

  it("meldt een import door een ander met het aantal en de naam", () => {
    receiveFromServer("issues-imported", {
      count: 3,
      createdBy: "Other",
      createdByUserId: OTHER,
    });
    expect(showPersistent).toHaveBeenCalledExactlyOnceWith(
      "3 onderwerpen geïmporteerd door Other",
      "info",
    );
  });

  it("bevestigt het eigen verwijderen van meerdere onderwerpen met het aantal", () => {
    receiveFromServer("issues-deleted", {
      ids: [1, 2],
      deletedBy: "Me",
      deletedByUserId: ME,
    });
    expect(showMessage).toHaveBeenCalledExactlyOnceWith(
      "2 onderwerpen verwijderd",
    );
  });

  it("meldt het verwijderen van meerdere onderwerpen door een ander", () => {
    receiveFromServer("issues-deleted", {
      ids: [1, 2],
      deletedBy: "Other",
      deletedByUserId: OTHER,
    });
    expect(showPersistent).toHaveBeenCalledExactlyOnceWith(
      "2 onderwerpen verwijderd door Other",
      "info",
    );
  });

  it("toont niets zonder ingelogde gebruiker", () => {
    loggedIn.value = false;
    receiveFromServer("issue-deleted", {
      id: 1,
      title: "Issue",
      deletedByUserId: ME,
    });
    expect(showMessage).not.toHaveBeenCalled();
  });
});
