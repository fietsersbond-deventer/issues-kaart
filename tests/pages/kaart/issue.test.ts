// @vitest-environment jsdom
//
// De pagina van een onderwerp (kaart/[id]).
// Opzet: helpers/appShell.
import { beforeEach, describe, expect, it } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import IssuePage from "../../../app/pages/kaart/[id].vue";
import { isExistingIssue } from "../../../shared/types/Issue";
import {
  setupAppShell,
  stubs,
  editing,
  connected,
  lockedBy,
  refreshIssue,
  isOutdated,
  refreshFailed,
} from "../../helpers/appShell";

setupAppShell();

let wrapper: VueWrapper;

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

describe("onderwerppagina", () => {
  const OTHER_EDITOR = "Andere gebruiker";
  const EDIT = 'button[aria-label="Bewerken"]';
  const CANCEL_EDIT = 'button[aria-label="Bewerken annuleren"]';
  const LOCKED = `button[aria-label="Bewerkt door ${OTHER_EDITOR}"]`;
  const DISCONNECTED_MESSAGE =
    "Verbinding verbroken - bewerken is niet mogelijk";

  beforeEach(() => {
    wrapper = mount(IssuePage, {
      global: {
        stubs,
        mocks: { isExistingIssue, $vuetify: { display: { mobile: false } } },
      },
    });
  });

  async function setState(state: {
    connected?: boolean;
    lockedBy?: string | false;
  }) {
    if (state.connected !== undefined) connected.value = state.connected;
    if (state.lockedBy !== undefined) lockedBy.value = state.lockedBy;
    await flushPromises();
  }

  it("toont de details van het onderwerp", () => {
    expect(exists("issue-details-stub")).toBe(true);
  });

  it("zet de bewerkmodus aan met Bewerken", async () => {
    await wrapper.get(EDIT).trigger("click");

    expect(editing.value).toBe(true);
  });

  it("kan bewerken ook zonder verbinding annuleren", async () => {
    await wrapper.get(EDIT).trigger("click");
    await setState({ connected: false });

    await wrapper.get(CANCEL_EDIT).trigger("click");

    expect(editing.value).toBe(false);
  });

  describe("als een ander het onderwerp bewerkt", () => {
    beforeEach(() => setState({ lockedBy: OTHER_EDITOR }));

    it("biedt Bewerken niet aan", () => {
      expect(exists(EDIT)).toBe(false);
    });

    it("toont wie het onderwerp bewerkt", () => {
      expect(exists(LOCKED)).toBe(true);
    });

    it("biedt Bewerken weer aan zodra de ander klaar is", async () => {
      await setState({ lockedBy: false });

      await wrapper.get(EDIT).trigger("click");

      expect(editing.value).toBe(true);
    });
  });

  describe("als er een nieuwere versie van het onderwerp is", () => {
    beforeEach(async () => {
      isOutdated.value = true;
      await flushPromises();
    });

    it("schakelt Bewerken uit tot die versie binnen is", async () => {
      expect(wrapper.get(EDIT).attributes("disabled")).toBeDefined();

      isOutdated.value = false;
      await flushPromises();

      expect(wrapper.get(EDIT).attributes("disabled")).toBeUndefined();
    });

    it("biedt een nieuwe poging aan als het ophalen mislukt", async () => {
      refreshFailed.value = true;
      await flushPromises();
      expect(wrapper.text()).toContain(
        "De nieuwste versie kon niet worden geladen",
      );

      await wrapper
        .findAll("button")
        .find((button) => button.text() === "Opnieuw proberen")!
        .trigger("click");

      expect(refreshIssue).toHaveBeenCalledOnce();
    });
  });

  describe("zonder verbinding", () => {
    beforeEach(() => setState({ connected: false, lockedBy: OTHER_EDITOR }));

    it("meldt dat bewerken niet mogelijk is", () => {
      expect(wrapper.text()).toContain(DISCONNECTED_MESSAGE);
    });

    it("biedt Bewerken niet aan", () => {
      expect(exists(EDIT)).toBe(false);
    });

    it("toont niet wie het onderwerp bewerkt", () => {
      expect(exists(LOCKED)).toBe(false);
    });

    it("toont weer wie het onderwerp bewerkt als de verbinding terug is", async () => {
      await setState({ connected: true });

      expect(exists(LOCKED)).toBe(true);
    });
  });

  it("stopt de bewerkmodus bij het verlaten van de pagina", async () => {
    await wrapper.get(EDIT).trigger("click");

    wrapper.unmount();

    expect(editing.value).toBe(false);
  });
});
