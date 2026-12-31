// @vitest-environment jsdom
//
// Meldingen bij wijzigingen door jezelf of anderen.
// Nep: useRealtime bewaart de luisteraar, zodat de test serverberichten kan
// nabootsen; useSnackbar en useUserSession (ingelogd als gebruiker 1).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import type { AnyWebSocketMessage } from "../../shared/types/WebSocketMessages";
import { vueGlobals, withSetup } from "../helpers/vue";
import { useIssueNotifications } from "../../app/composables/useIssueNotifications";

let receive: (message: AnyWebSocketMessage) => void;

const unsubscribe = vi.fn();

/** Opruimstappen na elke test: componenten unmounten, stores opheffen. */
const cleanups: Array<() => void> = [];

beforeEach(() => {
  vueGlobals();
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal("useRealtime", () => ({
    onReconnect: () => vi.fn(),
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

function receiveFromServer(type: string, payload: unknown) {
  receive({ type, payload } as AnyWebSocketMessage);
}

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

  it("bevestigt het eigen wijzigen van meerdere onderwerpen met het aantal", () => {
    receiveFromServer("issues-modified", {
      ids: [1, 2],
      modifiedBy: "Me",
      modifiedByUserId: ME,
    });
    expect(showMessage).toHaveBeenCalledExactlyOnceWith(
      "2 onderwerpen gewijzigd",
    );
  });

  it("meldt het wijzigen van meerdere onderwerpen door een ander", () => {
    receiveFromServer("issues-modified", {
      ids: [1, 2],
      modifiedBy: "Other",
      modifiedByUserId: OTHER,
    });
    expect(showPersistent).toHaveBeenCalledExactlyOnceWith(
      "2 onderwerpen gewijzigd door Other",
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
