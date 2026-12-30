// @vitest-environment jsdom
//
// Categorieën ophalen en wijzigen.
// De Pinia-store roept bij het laden van zijn module al `defineStore` aan en
// wordt daarom pas na vueGlobals geïmporteerd.
// Opzet: helpers/apiComposables.
import { describe, expect, it } from "vitest";
import {
  context,
  setupApiComposables,
  data,
  refresh,
  fetch,
  stores,
  lastRequest,
  changedByOtherClient,
  reconnect,
} from "../helpers/apiComposables";

type CategoriesApi = ReturnType<
  (typeof import("../../app/composables/useCategories"))["useCategories"]
>;

setupApiComposables();

describe("categorieën", () => {
  async function categoriesApi() {
    const { useCategories } =
      await import("../../app/composables/useCategories");
    const categories = context.scope.run(() => useCategories())!;
    stores.push(categories);
    return categories;
  }

  it("zoekt een categorie op id", async () => {
    data.value = [
      { id: 1, name: "Routes" },
      { id: 2, name: "Parkeren" },
    ];
    const { getCategory } = await categoriesApi();
    expect(getCategory(2)).toMatchObject({ name: "Parkeren" });
    expect(getCategory(3)).toBeUndefined();
    expect(getCategory(undefined)).toBeUndefined();
  });

  it("vraagt op welke categorieën in gebruik zijn", async () => {
    await (await categoriesApi()).getUsedIds();
    expect(lastRequest()).toMatchObject({
      url: "/api/admin/categories/usage",
    });
  });

  // Na elke geslaagde wijziging worden de categorieën opnieuw geladen.
  it.each([
    {
      action: "aanmaken",
      run: (api: CategoriesApi) =>
        api.create({ name: "Routes", color: "#fff" }),
    },
    {
      action: "wijzigen",
      run: (api: CategoriesApi) => api.update(1, { name: "New" }),
    },
    { action: "verwijderen", run: (api: CategoriesApi) => api.remove(1) },
  ])("laadt de categorieën opnieuw na $action", async ({ run }) => {
    await run(await categoriesApi());
    expect(refresh).toHaveBeenCalled();
  });

  it("laadt de categorieën niet opnieuw als verwijderen mislukt", async () => {
    const categories = await categoriesApi();
    fetch.mockResolvedValueOnce({ success: false });
    await categories.remove(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("laadt de categorieën opnieuw als een andere client ze wijzigt", async () => {
    await categoriesApi();
    changedByOtherClient("categories-changed");
    expect(refresh).toHaveBeenCalled();
  });

  it("laadt de categorieën niet opnieuw als een andere client tags wijzigt", async () => {
    await categoriesApi();
    changedByOtherClient("tags-changed");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("laadt de categorieën opnieuw na herverbinden", async () => {
    await categoriesApi();
    reconnect();
    expect(refresh).toHaveBeenCalled();
  });
});
