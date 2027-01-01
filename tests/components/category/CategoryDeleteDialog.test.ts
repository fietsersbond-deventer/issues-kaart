// @vitest-environment jsdom
//
// Het venster om een categorie te verwijderen.
// Mocks: Vuetify (eenvoudige stubs).
// Opzet: helpers/category.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import CategoryDeleteDialog from "../../../app/components/category/CategoryDeleteDialog.vue";
import { vueGlobals } from "../../helpers/vue";
import { stubs, usedCategory } from "../../helpers/category";

let wrapper: VueWrapper;

function buttonLabeled(label: string) {
  return wrapper.findAll("button").find((button) => button.text() === label)!;
}

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("verwijdervenster", () => {
  function mountDialog(error = "") {
    wrapper = mount(CategoryDeleteDialog, {
      props: { modelValue: true, category: usedCategory, error },
      global: { stubs },
    });
  }

  it("bevestigt het verwijderen met 'Ja, verwijder'", async () => {
    mountDialog();

    await buttonLabeled("Ja, verwijder").trigger("click");

    expect(wrapper.emitted("confirm")).toHaveLength(1);
  });

  describe("na een fout van de server", () => {
    const SERVER_ERROR = "In use";

    beforeEach(() => mountDialog(SERVER_ERROR));

    it("toont de foutmelding", () => {
      expect(wrapper.text()).toContain(SERVER_ERROR);
    });

    it("biedt verwijderen niet meer aan", () => {
      expect(wrapper.text()).not.toContain("Ja, verwijder");
    });

    it("sluit met Sluiten", async () => {
      await buttonLabeled("Sluiten").trigger("click");

      expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([false]);
    });
  });
});
