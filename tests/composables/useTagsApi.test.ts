// @vitest-environment jsdom
//
// Tags ophalen en wijzigen.
// De Pinia-store roept bij het laden van zijn module al `defineStore` aan en
// wordt daarom pas na vueGlobals geïmporteerd.
// Opzet: helpers/apiComposables.
import { describe, expect, it } from "vitest";
import {
  context,
  setupApiComposables,
  data,
  refresh,
  status,
  fetch,
  stores,
  lastRequest,
  changedByOtherClient,
  reconnect,
} from "../helpers/apiComposables";

type TagsApi = ReturnType<
  (typeof import("../../app/composables/useTagsApi"))["useTagsApi"]
>;

setupApiComposables();

describe("tags-API", () => {
  async function tagsApi() {
    data.value = [
      { id: 1, tag: "bike", label: "Bicycle", description: null, icon: null },
    ];
    const { useTagsApi } = await import("../../app/composables/useTagsApi");
    const tags = context.scope.run(() => useTagsApi())!;
    stores.push(tags);
    return tags;
  }

  it("geeft de namen van alle tags", async () => {
    expect((await tagsApi()).list).toEqual(["bike"]);
  });

  it("is geladen na het eerste antwoord, ook tijdens opnieuw laden", async () => {
    status.value = "pending";
    const tags = await tagsApi();
    expect(tags.isLoaded).toBe(false);

    status.value = "success";
    status.value = "pending";

    expect(tags.isLoaded).toBe(true);
  });

  it("geeft het label van een bekende tag", async () => {
    expect((await tagsApi()).getTag("bike").label).toBe("Bicycle");
  });

  it("geeft voor een onbekende tag een tag met de naam als label", async () => {
    expect((await tagsApi()).getTag("unknown")).toMatchObject({
      tag: "unknown",
      label: "unknown",
      description: null,
      icon: null,
    });
  });

  it("wijzigt een tag via zijn id", async () => {
    await (await tagsApi()).update(1, { label: "changed" });
    expect(lastRequest()).toMatchObject({
      url: "/api/tags/1",
      method: "PATCH",
      body: { label: "changed" },
    });
  });

  // Na elke geslaagde wijziging worden de tags opnieuw geladen.
  it.each([
    { action: "aanmaken", run: (tags: TagsApi) => tags.create({ tag: "new" }) },
    { action: "wijzigen", run: (tags: TagsApi) => tags.update(1, {}) },
    { action: "verwijderen", run: (tags: TagsApi) => tags.remove(1) },
  ])("laadt de tags opnieuw na $action", async ({ run }) => {
    await run(await tagsApi());
    expect(refresh).toHaveBeenCalled();
  });

  it("laadt de tags niet opnieuw als verwijderen mislukt", async () => {
    const tags = await tagsApi();
    fetch.mockResolvedValueOnce({ success: false });
    await tags.remove(999);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("laadt de tags opnieuw als een andere client tags wijzigt", async () => {
    await tagsApi();
    changedByOtherClient("tags-changed");
    expect(refresh).toHaveBeenCalled();
  });

  it("laadt de tags niet opnieuw als een andere client categorieën wijzigt", async () => {
    await tagsApi();
    changedByOtherClient("categories-changed");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("laadt de tags opnieuw na herverbinden", async () => {
    await tagsApi();
    reconnect();
    expect(refresh).toHaveBeenCalled();
  });
});
