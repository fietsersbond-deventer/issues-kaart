// @vitest-environment jsdom
//
// De pagina voor een nieuw onderwerp.
// Opzet: helpers/appShell.
import { beforeEach, describe, expect, it } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { Slot } from "../../helpers/ui";
import NewIssuePage from "../../../app/pages/kaart/new.vue";
import { setupAppShell, stubs, startNewIssue } from "../../helpers/appShell";

setupAppShell();

let wrapper: VueWrapper;

describe("pagina voor een nieuw onderwerp", () => {
  const CANCEL = 'button[aria-label="Annuleren"]';

  beforeEach(() => {
    wrapper = mount(NewIssuePage, {
      global: {
        stubs: { ...stubs, IssueFullscreenDialog: Slot },
      },
    });
  });

  it("is alleen voor ingelogde gebruikers en stuurt anderen naar de kaart", () => {
    expect(globalThis.definePageMeta).toHaveBeenCalledWith({
      middleware: "auth",
      navigateUnauthenticatedTo: "/kaart",
    });
  });

  it("begint bij het openen met een leeg concept", () => {
    expect(startNewIssue).toHaveBeenCalledOnce();
  });

  it("toont direct het formulier voor een nieuw onderwerp", () => {
    expect(wrapper.get("issue-edit-form-stub").attributes("is-new")).toBe(
      "true",
    );
  });

  it("gaat bij annuleren terug naar de kaart", async () => {
    await wrapper.get(CANCEL).trigger("click");

    expect(globalThis.navigateTo).toHaveBeenCalledWith("/kaart");
  });

  it("gaat terug naar de kaart als het formulier wordt geannuleerd", async () => {
    wrapper.getComponent({ name: "IssueEditForm" }).vm.$emit("cancel");
    await flushPromises();

    expect(globalThis.navigateTo).toHaveBeenCalledWith("/kaart");
  });
});
