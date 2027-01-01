// @vitest-environment jsdom
//
// De tabel met categorieën.
// Mocks: Vuetify (eenvoudige stubs).
// Opzet: helpers/category.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import CategoryTable from "../../../app/components/category/CategoryTable.vue";
import { vueGlobals } from "../../helpers/vue";
import { stubs, usedCategory } from "../../helpers/category";
import type { Category } from "../../../shared/types/Category";

const unusedCategory = { ...usedCategory, id: 2, name: "Unused" } as Category;

let wrapper: VueWrapper;

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("categorietabel", () => {
  beforeEach(() => {
    wrapper = mount(CategoryTable, {
      props: {
        categories: [usedCategory, unusedCategory],
        usedIds: [usedCategory.id],
      },
      global: { stubs },
    });
  });

  /** Elke rij heeft een bewerk- en een verwijderknop, in die volgorde. */
  function editButton(row: number) {
    return wrapper.findAll("tbody tr")[row]!.findAll("button")[0]!;
  }
  function deleteButton(row: number) {
    return wrapper.findAll("tbody tr")[row]!.findAll("button")[1]!;
  }

  it("meldt welke categorie bewerkt moet worden", async () => {
    await editButton(0).trigger("click");

    expect(wrapper.emitted("edit")?.[0]?.[0]).toEqual(usedCategory);
  });

  it("verwijdert een categorie die in gebruik is niet", async () => {
    await deleteButton(0).trigger("click");

    expect(wrapper.emitted("delete")).toBeUndefined();
  });

  it("legt in een tooltip uit dat de categorie in gebruik is", () => {
    expect(
      wrapper.find('[data-tooltip="Deze categorie wordt gebruikt"]').exists(),
    ).toBe(true);
  });

  it("meldt welke ongebruikte categorie verwijderd moet worden", async () => {
    await deleteButton(1).trigger("click");

    expect(wrapper.emitted("delete")?.[0]?.[0]).toMatchObject({
      id: unusedCategory.id,
    });
  });
});
