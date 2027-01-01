// @vitest-environment jsdom
//
// Categoriebeheer. Mocks: useCategories, de categorietabel en de vensters; de test
// stuurt hun events zelf. De tabel toont alleen het aantal categorieën.
// Opzet: helpers/adminPages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { shallowRef } from "vue";
import { childStub, setupAdminPage, stubs } from "../../helpers/adminPages";
import CategoriesPage from "../../../app/pages/admin/categories/index.vue";

setupAdminPage();

let wrapper: VueWrapper;
afterEach(() => wrapper.unmount());

const CategoryTableStub = childStub("CategoryTable");
const CategoryDialogStub = childStub("CategoryDialog");
const CategoryDeleteDialogStub = childStub("CategoryDeleteDialog");

const pageStubs = {
  ...stubs,
  CategoryTable: CategoryTableStub,
  CategoryDialog: CategoryDialogStub,
  CategoryDeleteDialog: CategoryDeleteDialogStub,
};
const create = vi.fn();
const update = vi.fn();
const remove = vi.fn();
const categories = shallowRef<Record<string, unknown>[]>([]);

beforeEach(() => {
  create.mockReset();
  update.mockReset();
  remove.mockReset();
  vi.stubGlobal("useCategories", () => ({
    categories,
    create,
    update,
    remove,
    getUsedIds: async () => [],
  }));
});

describe("categoriebeheer", () => {
  const routes = { id: 1, name: "Routes" };
  const newCategory = { id: 2, name: "New" };

  beforeEach(async () => {
    categories.value = [routes, newCategory];
    wrapper = mount(CategoriesPage, { global: { stubs: pageStubs } });
    await flushPromises();
  });

  async function emitFrom(
    stub: ReturnType<typeof childStub>,
    event: string,
    ...args: unknown[]
  ) {
    wrapper.getComponent(stub).vm.$emit(event, ...args);
    await flushPromises();
  }

  it("maakt een nieuwe categorie aan met de gegevens uit het venster", async () => {
    const data = { name: "Other", color: "#fff", description: "" };

    await emitFrom(CategoryDialogStub, "save", data);

    expect(create).toHaveBeenCalledWith(data);
  });

  it("geeft de bijgewerkte lijst uit de store door aan de tabel", async () => {
    // De store ververst zijn lijst na het aanmaken.
    create.mockImplementationOnce(async () => {
      categories.value = [...categories.value, { id: 3, name: "Other" }];
    });

    await emitFrom(CategoryDialogStub, "save", { name: "Other" });

    expect(wrapper.getComponent(CategoryTableStub).text()).toBe("3");
  });

  it("slaat een bewerkte categorie op onder haar id", async () => {
    const changes = {
      name: "Changed",
      icon: "mdi-bike",
      icon_data_url: "data:x",
    };
    await emitFrom(CategoryTableStub, "edit", routes);

    await emitFrom(CategoryDialogStub, "save", changes);

    expect(update).toHaveBeenCalledWith(routes.id, changes);
  });

  it("wist het icoon met null als het in het venster is weggehaald", async () => {
    await emitFrom(CategoryTableStub, "edit", routes);

    await emitFrom(CategoryDialogStub, "save", {
      name: "Routes",
      icon: undefined,
      icon_data_url: undefined,
    });

    expect(update).toHaveBeenCalledWith(routes.id, {
      name: "Routes",
      icon: null,
      icon_data_url: null,
    });
  });

  describe("verwijderen", () => {
    beforeEach(() => emitFrom(CategoryTableStub, "delete", routes));

    it("toont de foutmelding van de server als verwijderen geweigerd wordt", async () => {
      remove.mockRejectedValueOnce({ data: { message: "In use" } });

      await emitFrom(CategoryDeleteDialogStub, "confirm");

      expect(
        wrapper.getComponent(CategoryDeleteDialogStub).props("error"),
      ).toBe("In use");
    });

    it("houdt een geweigerde categorie in de lijst", async () => {
      remove.mockRejectedValueOnce({ data: { message: "In use" } });

      await emitFrom(CategoryDeleteDialogStub, "confirm");

      expect(categories.value).toEqual([routes, newCategory]);
    });

    it("haalt een verwijderde categorie uit de lijst", async () => {
      remove.mockResolvedValueOnce({ success: true });

      await emitFrom(CategoryDeleteDialogStub, "confirm");

      expect(categories.value).toEqual([newCategory]);
    });
  });
});
