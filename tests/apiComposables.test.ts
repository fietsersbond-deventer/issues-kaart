// @vitest-environment jsdom
//
// Tests voor de composables die met de API praten: onderwerpen, teksten, tags,
// gebruikers, categorieën, reacties, de import en de toegang tot beheer. Getest wordt welke verzoeken
// ze sturen en wanneer ze hun gegevens opnieuw laden.
//
// Echt zijn Vue, Pinia en de composables zelf. Nep zijn de Nuxt-functies:
// - $fetch: onthoudt elk verzoek en antwoordt standaard { success: true, id: 1 };
// - useFetch: geeft vaste `data` en een `refresh` die alleen onthoudt dat hij
//   werd aangeroepen;
// - useRealtime: bewaart de luisteraar en de herverbindingshandler, zodat de
//   test berichten van andere clients en een herverbinding kan nabootsen.
//
// useTagsApi en useCategories zijn Pinia-stores die bij het laden van hun module
// al `defineStore` aanroepen; die worden pas na vueGlobals geïmporteerd.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, effectScope, ref, type EffectScope } from "vue";
import { vueGlobals } from "./helpers/vue";
import { useIssuesMethods } from "../app/composables/useIssuesMethods";
import {
  useAdminTexts,
  useCachedTexts,
  useTexts,
} from "../app/composables/useTexts";
import { useIssueTerms } from "../app/composables/useIssueTerms";
import { useUsersApi } from "../app/composables/useUsersApi";
import { useCommentsApi } from "../app/composables/useCommentsApi";
import { useImportApi } from "../app/composables/useImportApi";
import { useImportImages } from "../app/composables/useImportImages";
import { useAdminSections } from "../app/composables/useAdminSections";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

type TagsApi = ReturnType<
  (typeof import("../app/composables/useTagsApi"))["useTagsApi"]
>;
type CategoriesApi = ReturnType<
  (typeof import("../app/composables/useCategories"))["useCategories"]
>;

// ---------------------------------------------------------------------------
// Nep-Nuxt
// ---------------------------------------------------------------------------

const data = ref<unknown[]>([]);
const refresh = vi.fn().mockResolvedValue(undefined);
const fetch = vi.fn();
let receive: (message: { type: string; payload: unknown }) => void;
let reconnect: () => void;

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

let scope: EffectScope;
/** Na elke test op te heffen Pinia-stores. */
const stores: Array<{ $dispose(): void }> = [];

beforeEach(() => {
  vueGlobals();
  scope = effectScope();
  vi.stubGlobal("useRealtime", () => ({
    subscribe: (listener: typeof receive) => {
      receive = listener;
      return vi.fn();
    },
    onReconnect: (handler: () => void) => {
      reconnect = handler;
      return vi.fn();
    },
  }));
  vi.stubGlobal("useFetch", () => ({ data, refresh }));
  vi.stubGlobal("$fetch", fetch);
  fetch.mockReset().mockResolvedValue({ success: true, id: 1 });
  refresh.mockClear();
  data.value = [];
});
afterEach(() => {
  stores.splice(0).forEach((store) => store.$dispose());
  scope.stop();
  vi.unstubAllGlobals();
});

/** Url en opties van het laatste verzoek. */
function lastRequest() {
  const [url, options] = fetch.mock.lastCall!;
  return { url, ...options };
}

/** Een bericht van de server dat een andere client iets heeft gewijzigd. */
function changedByOtherClient(type: "tags-changed" | "categories-changed") {
  receive({ type, payload: {} });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("onderwerpen-API", () => {
  const draft = { title: "New", description: "text", tags: [] };

  it("haalt een onderwerp op", async () => {
    await useIssuesMethods().get(1);
    expect(fetch).toHaveBeenLastCalledWith("/api/issues/1", { method: "GET" });
  });

  it("maakt een onderwerp aan", async () => {
    await useIssuesMethods().create(draft);
    expect(fetch).toHaveBeenLastCalledWith("/api/issues", {
      method: "POST",
      body: draft,
    });
  });

  it("wijzigt een onderwerp", async () => {
    const methods = useIssuesMethods();
    const issue = { id: 1, ...draft } as Parameters<typeof methods.update>[1];
    await methods.update(1, issue);
    expect(fetch).toHaveBeenLastCalledWith("/api/issues/1", {
      method: "PATCH",
      body: issue,
    });
  });

  it("vraagt de server om een unieke slug", async () => {
    fetch.mockResolvedValueOnce({ slug: "de-brink-op-slot-2" });

    const result = await useIssuesMethods().getUniqueSlug(
      "de brink op slot",
      1,
    );

    expect(result).toEqual({ slug: "de-brink-op-slot-2" });
    expect(fetch).toHaveBeenLastCalledWith("/api/issues/slug", {
      method: "POST",
      body: { slug: "de brink op slot", issueId: 1 },
    });
  });

  it("verwijdert een onderwerp en geeft alleen het id terug", async () => {
    expect(await useIssuesMethods().remove(1)).toEqual({ id: 1 });
    expect(lastRequest()).toMatchObject({
      url: "/api/issues/1",
      method: "DELETE",
    });
  });

  it("geeft de URL van de afbeelding van een onderwerp", () => {
    expect(useIssuesMethods().getImageUrl(4)).toBe("/api/issues/4/image");
  });

  it("geeft een mislukt verzoek door als fout", async () => {
    fetch.mockRejectedValueOnce(new Error("offline"));
    await expect(useIssuesMethods().create(draft)).rejects.toThrow("offline");
  });
});

describe("teksten", () => {
  beforeEach(() => {
    data.value = [{ key: "intro", text: "Hello", text_type: "plain" }];
  });

  it("zoekt een tekst op sleutel", () => {
    expect(useTexts().getText("intro")).toMatchObject({ text: "Hello" });
  });

  it("geeft niets voor een onbekende sleutel", () => {
    expect(useTexts().getText("missing")).toBeUndefined();
  });

  it("slaat een tekst op en laadt daarna de teksten opnieuw", async () => {
    await useTexts().updateText("intro", "Updated");
    expect(fetch).toHaveBeenLastCalledWith("/api/texts/intro", {
      method: "PATCH",
      body: { text: "Updated" },
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("laadt de teksten niet opnieuw als opslaan mislukt", async () => {
    fetch.mockRejectedValueOnce(new Error("save failed"));
    await expect(useTexts().updateText("intro", "Lost")).rejects.toThrow(
      "save failed",
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("useAdminTexts geeft de geladen beheerteksten terug", () => {
    expect(useAdminTexts()).toMatchObject({ data, refresh });
  });
});

// useIssueTerms leest de echte useCachedTexts; useNuxtData geeft de teksten
// uit `data`, zoals app.vue ze in de cache zet.
describe("woord voor een onderwerp", () => {
  beforeEach(() => {
    vi.stubGlobal("useNuxtData", () => ({ data }));
    vi.stubGlobal("useCachedTexts", useCachedTexts);
  });

  /** Zet issue.singular en issue.plural in de tekstcache. */
  function setTerms(singular: string, plural: string) {
    data.value = [
      { key: "issue.singular", text: singular, text_type: "plain" },
      { key: "issue.plural", text: plural, text_type: "plain" },
    ];
  }

  it("gebruikt de woorden uit de teksttabel", () => {
    setTerms("knelpunt", "knelpunten");

    const { singular, plural } = useIssueTerms();

    expect([singular.value, plural.value]).toEqual(["knelpunt", "knelpunten"]);
  });

  it("geeft de woorden ook met een hoofdletter, voor het begin van een zin", () => {
    setTerms("aandachtspunt", "aandachtspunten");

    const { capitalSingular, capitalPlural } = useIssueTerms();

    expect([capitalSingular.value, capitalPlural.value]).toEqual([
      "Aandachtspunt",
      "Aandachtspunten",
    ]);
  });

  it("zet een woord met hoofdletter midden in een zin in kleine letters", () => {
    setTerms("Knelpunt", "Knelpunten");

    expect(useIssueTerms().singular.value).toBe("knelpunt");
  });

  it("valt terug op onderwerp zolang de teksten niet geladen zijn", () => {
    data.value = null;

    const { singular, plural } = useIssueTerms();

    expect([singular.value, plural.value]).toEqual([
      "onderwerp",
      "onderwerpen",
    ]);
  });

  it("valt terug op onderwerp als het woord leeg is gemaakt", () => {
    setTerms("  ", "");

    const { singular, plural } = useIssueTerms();

    expect([singular.value, plural.value]).toEqual([
      "onderwerp",
      "onderwerpen",
    ]);
  });
});

describe("tags-API", () => {
  async function tagsApi() {
    data.value = [
      { id: 1, tag: "bike", label: "Bicycle", description: null, icon: null },
    ];
    const { useTagsApi } = await import("../app/composables/useTagsApi");
    const tags = scope.run(() => useTagsApi())!;
    stores.push(tags);
    return tags;
  }

  it("geeft de namen van alle tags", async () => {
    expect((await tagsApi()).list).toEqual(["bike"]);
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

describe("toegang tot beheer", () => {
  const user = ref<{ id: number } | null>({ id: 3 });
  const loggedIn = computed(() => user.value !== null);
  const requestFetch = vi.fn();

  beforeEach(() => {
    user.value = { id: 3 };
    requestFetch.mockReset().mockResolvedValue(["tags", "texts"]);
    vi.stubGlobal("useUserSession", () => ({ user, loggedIn }));
    vi.stubGlobal("useRequestFetch", () => requestFetch);
    vi.stubGlobal("useRoles", () => ({ isAdmin: ref(false) }));
  });

  function asAdmin() {
    vi.stubGlobal("useRoles", () => ({ isAdmin: ref(true) }));
  }

  it("geeft een gewone gebruiker de onderdelen die open staan", async () => {
    const sections = useAdminSections();
    await sections.load();

    expect(sections.available.value).toEqual(["tags", "texts"]);
    expect(sections.hasAdminAccess.value).toBe(true);
  });

  it("geeft een gewone gebruiker zonder open onderdelen geen toegang", async () => {
    requestFetch.mockResolvedValue([]);
    const sections = useAdminSections();
    await sections.load();

    expect(sections.hasAdminAccess.value).toBe(false);
  });

  it("geeft een admin alle onderdelen", () => {
    asAdmin();

    expect(useAdminSections().available.value).toEqual([
      "categories",
      "tags",
      "texts",
      "import",
    ]);
  });

  it("haalt de onderdelen één keer op per gebruiker", async () => {
    await useAdminSections().load();
    await useAdminSections().load();

    expect(requestFetch).toHaveBeenCalledOnce();
  });

  it("haalt de onderdelen opnieuw op voor een andere gebruiker", async () => {
    await useAdminSections().load();
    user.value = { id: 4 };

    await useAdminSections().load();

    expect(requestFetch).toHaveBeenCalledTimes(2);
  });

  it("geeft geen toegang en probeert het later opnieuw als ophalen mislukt", async () => {
    requestFetch.mockRejectedValueOnce(new Error("offline"));
    const sections = useAdminSections();

    await sections.load();
    expect(sections.hasAdminAccess.value).toBe(false);

    await sections.load();
    expect(sections.hasAdminAccess.value).toBe(true);
  });

  it("haalt niets op zonder ingelogde gebruiker", async () => {
    user.value = null;

    await useAdminSections().load();

    expect(requestFetch).not.toHaveBeenCalled();
    expect(useAdminSections().hasAdminAccess.value).toBe(false);
  });

  it("slaat de open onderdelen op en neemt het antwoord over", async () => {
    asAdmin();
    fetch.mockResolvedValue(["import"]);
    const sections = useAdminSections();

    await sections.setOpenToUsers(["import"]);

    expect(lastRequest()).toMatchObject({
      url: "/api/admin/sections",
      method: "PUT",
      body: { openToUsers: ["import"] },
    });
    expect(sections.openToUsers.value).toEqual(["import"]);
  });
});

describe("gebruikers-API", () => {
  // Na elke geslaagde wijziging worden de gebruikers opnieuw geladen.
  it.each([
    {
      action: "aanmaken",
      run: () => useUsersApi().create({ username: "new", password: "pw" }),
    },
    {
      action: "wijzigen",
      run: () => useUsersApi().update(1, { username: "changed", role: "user" }),
    },
    { action: "verwijderen", run: () => useUsersApi().remove(1) },
  ])("laadt de gebruikers opnieuw na $action", async ({ run }) => {
    await run();
    expect(refresh).toHaveBeenCalled();
  });

  it("verwijdert een gebruiker", async () => {
    await useUsersApi().remove(1);
    expect(lastRequest()).toMatchObject({
      url: "/api/admin/users/1",
      method: "DELETE",
    });
  });

  it("laadt de gebruikers niet opnieuw als wijzigen mislukt", async () => {
    fetch.mockRejectedValueOnce(new Error("denied"));
    await expect(
      useUsersApi().update(1, { username: "bad", role: "admin" }),
    ).rejects.toThrow("denied");
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("categorieën", () => {
  async function categoriesApi() {
    const { useCategories } = await import("../app/composables/useCategories");
    const categories = scope.run(() => useCategories())!;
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

  it("vraagt op welke onderwerpen elke categorie gebruiken", async () => {
    await (await categoriesApi()).getUsage();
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

describe("reacties-API", () => {
  it("haalt de reacties van een onderwerp op", async () => {
    await useCommentsApi().list(1);
    expect(fetch).toHaveBeenLastCalledWith("/api/issues/1/comments", {
      method: "GET",
    });
  });

  it("plaatst een reactie bij een onderwerp", async () => {
    await useCommentsApi().create(1, "New comment");
    expect(fetch).toHaveBeenLastCalledWith("/api/issues/1/comments", {
      method: "POST",
      body: { body: "New comment" },
    });
  });

  it("wijzigt een reactie", async () => {
    await useCommentsApi().update(2, "Updated comment");
    expect(fetch).toHaveBeenLastCalledWith("/api/comments/2", {
      method: "PATCH",
      body: { body: "Updated comment" },
    });
  });

  it("verwijdert een reactie standaard zacht", async () => {
    await useCommentsApi().remove(2);
    expect(fetch).toHaveBeenLastCalledWith("/api/comments/2", {
      method: "DELETE",
    });
  });

  it("verwijdert een reactie definitief als dat gevraagd wordt", async () => {
    await useCommentsApi().remove(2, true);
    expect(fetch).toHaveBeenLastCalledWith("/api/comments/2?hard=true", {
      method: "DELETE",
    });
  });
});

describe("import-API", () => {
  it("laat de server een externe afbeelding downloaden en geeft de referentie terug", async () => {
    fetch.mockResolvedValueOnce({ ref: "import-image:1" });

    const ref = await useImportApi().downloadImage("https://img.test/a.png");

    expect(ref).toBe("import-image:1");
    expect(fetch).toHaveBeenLastCalledWith("/api/admin/import/image", {
      method: "POST",
      body: { url: "https://img.test/a.png" },
    });
  });

  it("uploadt een afbeelding uit een KMZ-bestand als blob van het juiste type", async () => {
    fetch.mockResolvedValueOnce({ ref: "import-image:2" });
    const bytes = new Uint8Array([1, 2]);

    const ref = await useImportApi().uploadImage({ bytes, type: "image/png" });

    expect(ref).toBe("import-image:2");
    const { headers, body } = lastRequest();
    expect(headers).toEqual({ "Content-Type": "image/png" });
    expect(body).toBeInstanceOf(Blob);
    expect((body as Blob).size).toBe(bytes.length);
  });

  it("stuurt de import naar de server", async () => {
    const request = {
      geojson: { type: "FeatureCollection" as const, features: [] },
      settings: { title: "T", description: "D", fields: [] },
      mappings: {},
    };
    await useImportApi().importIssues(request);
    expect(fetch).toHaveBeenLastCalledWith("/api/admin/import", {
      method: "POST",
      body: request,
    });
  });
});

describe("importafbeeldingen", () => {
  // Nep-import-API. downloadImage geeft "import-image:<url>" terug, behalve:
  // - "bad": serverfout met melding in `data.message`;
  // - "plain": gewone Error;
  // - "odd": gooit iets dat geen Error is;
  // - "flaky": mislukt alleen de eerste keer.
  // uploadImage geeft altijd "import-image:kmz" terug.
  const KMZ_SOURCE = "kmz-file:a.png";
  const MISSING_KMZ_SOURCE = "kmz-file:missing.png";
  const kmzImage = { bytes: new Uint8Array([1]), type: "image/png" };
  const archive = new Map([[KMZ_SOURCE, kmzImage]]);

  let flakyFailed: boolean;
  const downloadImage = vi.fn(async (url: string) => {
    if (url === "bad") {
      throw Object.assign(new Error("x"), { data: { message: "HTTP 404" } });
    }
    if (url === "plain") throw new Error("Netwerkfout");
    if (url === "odd") throw "odd";
    if (url === "flaky" && !flakyFailed) {
      flakyFailed = true;
      throw new Error("Tijdelijk");
    }
    return `import-image:${url}`;
  });
  const uploadImage = vi.fn(async () => "import-image:kmz");

  beforeEach(() => {
    flakyFailed = false;
    downloadImage.mockClear();
    uploadImage.mockClear();
    vi.stubGlobal("useImportApi", () => ({ downloadImage, uploadImage }));
  });

  function sourcesWith(images: { value: Array<{ source: string }> }) {
    return images.value.map(({ source }) => source);
  }

  it("laat externe afbeeldingen door de server downloaden", async () => {
    const images = useImportImages();
    await images.download(["ok1"]);
    expect(images.replacements()).toEqual(
      new Map([["ok1", "import-image:ok1"]]),
    );
  });

  it("uploadt afbeeldingen uit het KMZ-bestand", async () => {
    const images = useImportImages();
    await images.download([KMZ_SOURCE], archive);
    expect(uploadImage).toHaveBeenCalledWith(kmzImage);
    expect(images.replacements()).toEqual(
      new Map([[KMZ_SOURCE, "import-image:kmz"]]),
    );
  });

  // Elke soort fout geeft een eigen melding.
  it.each([
    { source: "bad", error: "HTTP 404" },
    { source: "plain", error: "Netwerkfout" },
    { source: "odd", error: "Verwerken mislukt" },
    {
      source: MISSING_KMZ_SOURCE,
      error: "Afbeelding ontbreekt in het KMZ-bestand",
    },
  ])("meldt '$error' als $source mislukt", async ({ source, error }) => {
    const images = useImportImages();
    await images.download([source], archive);
    expect(images.failed.value).toMatchObject([{ source, error }]);
  });

  it("verwerkt geslaagde en mislukte afbeeldingen allemaal", async () => {
    const images = useImportImages();
    await images.download(["ok1", "bad", KMZ_SOURCE, "plain"], archive);
    expect(sourcesWith(images.done)).toEqual(["ok1", KMZ_SOURCE]);
    expect(sourcesWith(images.failed)).toEqual(["bad", "plain"]);
  });

  it("vervangt een mislukte afbeelding door null, zodat hij verdwijnt", async () => {
    const images = useImportImages();
    await images.download(["bad"]);
    expect(images.replacements()).toEqual(new Map([["bad", null]]));
  });

  it("is na afloop niet meer bezig", async () => {
    const images = useImportImages();
    await images.download(["ok1", "bad"]);
    expect(images.isDownloading.value).toBe(false);
  });

  it("downloadt al verwerkte afbeeldingen niet opnieuw", async () => {
    const images = useImportImages();
    await images.download(["ok1"]);
    await images.download(["ok1", "ok2"]);
    expect(downloadImage.mock.calls.map(([url]) => url)).toEqual([
      "ok1",
      "ok2",
    ]);
    expect(sourcesWith(images.done)).toEqual(["ok1", "ok2"]);
  });

  it("probeert mislukte afbeeldingen opnieuw", async () => {
    const images = useImportImages();
    await images.download(["flaky"]);

    await images.retryFailed();

    expect(images.failed.value).toEqual([]);
    expect(sourcesWith(images.done)).toEqual(["flaky"]);
  });

  it("reset maakt de lijst leeg", async () => {
    const images = useImportImages();
    await images.download(["ok1"]);
    images.reset();
    expect(images.images.value).toEqual([]);
  });
});
