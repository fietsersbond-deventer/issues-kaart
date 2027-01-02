// @vitest-environment jsdom
//
// Tests voor het bewerkformulier van een onderwerp (IssueEditForm.client.vue) met
// de echte SlugInput, EditorStreetViewDialog, IssueDeleteDialog en
// IssueRemovedImages.
//
// Gemockt zijn:
// - de Vuetify-componenten: eenvoudige HTML-stubs uit helpers/ui; dialogen
//   zijn daardoor altijd zichtbaar (de bevestigknop staat onderaan de pagina);
// - de Quill-editor en de tag- en categoriekeuze: lege stubs;
// - useIssuesMethods: create/update/remove onthouden alleen de aanroep;
//   getUniqueSlug geeft standaard de gevraagde slug terug (die is vrij) en
//   getRemovedImages een lege lijst;
// - confirm: de gebruiker kiest standaard OK;
// - verbinding en locks: verbonden zolang `connected` waar is, nooit gelockt;
// - navigateTo, useMatomoTracking, showError en $fetch onthouden alleen de aanroep;
// - de pagina draait op https://issues.example.test, route /kaart/draft;
// - ingelogd als "Tester".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { computed, reactive, ref } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Field, Form, uiStubs } from "../../helpers/ui";
import { editorComponents } from "../../helpers/editor";
import type { Issue, NewIssue } from "../../../shared/types/Issue";
import IssueEditForm from "../../../app/components/issue/IssueEditForm.client.vue";
import IssueDeleteDialog from "../../../app/components/issue/IssueDeleteDialog.vue";
import IssueRemovedImages from "../../../app/components/issue/IssueRemovedImages.vue";
import EditorStreetViewDialog from "../../../app/components/editor/EditorStreetViewDialog.vue";
import SlugInput from "../../../app/components/SlugInput.vue";

vi.mock("@vueup/vue-quill", () => ({
  QuillEditor: { name: "QuillEditor", template: "<div />" },
  loadQuill: vi.fn().mockResolvedValue({ register: vi.fn() }),
}));
vi.mock("quill-image-compress", () => ({ imageCompressor: {} }));

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const ORIGIN = "https://issues.example.test";
const EXISTING_ID = 3;
/** Zo lang wacht de editor na de laatste toetsaanslag in de titel. */
const TITLE_SETTLE_MS = 400;

/** Een nieuw onderwerp met titel, slug, omschrijving, categorie en locatie. */
const draft = (): NewIssue => ({
  title: "Draft",
  slug: "draft",
  description: "text",
  tags: [],
  category_id: 1,
  geometry: { type: "Point", coordinates: [6, 52] },
});

const existingIssue = () => ({ ...draft(), id: EXISTING_ID }) as Issue;

/** Een nieuw onderwerp zonder titel, slug en locatie. */
const emptyDraft = (): NewIssue => ({
  title: "",
  description: "text",
  tags: [],
});

const streetViewPreview = {
  lat: 52,
  lng: 6,
  heading: 0,
  pitch: 0,
  fov: 90,
  panoId: "pano",
  previewDataUrl: "data:image/png;base64,YQ==",
  embedSrc: "https://www.google.com/maps/embed?pb=example",
};

// ---------------------------------------------------------------------------
// Mock-Nuxt
// ---------------------------------------------------------------------------

const update = vi.fn();
const create = vi.fn();
const remove = vi.fn();
const getUniqueSlug = vi.fn();
const getRemovedImages = vi.fn();
const deleteRemovedImage = vi.fn();
const confirmDelete = vi.fn();
const navigate = vi.fn();
const trackEvent = vi.fn();
const showError = vi.fn();
const fetch = vi.fn();
const refreshLock = vi.fn();
const editing = ref(true);
const connected = ref(true);
const currentRoute = ref({ path: "/kaart/draft" });

beforeEach(() => {
  vueGlobals();
  vi.clearAllMocks();
  getUniqueSlug.mockImplementation(async (slug: string) => ({ slug }));
  getRemovedImages.mockReset().mockResolvedValue([]);
  deleteRemovedImage.mockReset();
  confirmDelete.mockReset().mockReturnValue(true);
  vi.stubGlobal("confirm", confirmDelete);
  editing.value = true;
  connected.value = true;
  currentRoute.value = { path: "/kaart/draft" };
  vi.stubGlobal("useRouter", () => ({ currentRoute }));
  vi.stubGlobal("useIssuesMethods", () => ({
    update,
    create,
    getUniqueSlug,
    remove,
    getRemovedImages,
    deleteRemovedImage,
  }));
  vi.stubGlobal("useIssueEditLock", vi.fn());
  vi.stubGlobal("useIssueLocks", () => ({ refreshLock }));
  vi.stubGlobal("useIssueEditAvailability", () => ({
    isConnected: computed(() => connected.value),
    isLockedByOther: computed(() => false),
    canEdit: computed(() => connected.value),
  }));
  vi.stubGlobal("storeToRefs", (value: unknown) => value);
  vi.stubGlobal("useCategories", () => ({ categories: ref([]) }));
  vi.stubGlobal("useIsEditing", () => ({ isEditing: editing }));
  vi.stubGlobal("useConnectionStatus", () => ({ isConnected: connected }));
  vi.stubGlobal("useMatomoTracking", () => ({ trackEvent }));
  vi.stubGlobal("useSnackbar", () => ({ showError }));
  vi.stubGlobal("useUserSession", () => ({ user: ref({ name: "Tester" }) }));
  vi.stubGlobal("useTagsApi", () => ({ refreshTags: vi.fn() }));
  vi.stubGlobal("navigateTo", navigate);
  vi.stubGlobal("useRoute", () => ({ params: { id: "draft" }, query: {} }));
  vi.stubGlobal("useRequestURL", () => new URL(`${ORIGIN}/kaart/new`));
  vi.stubGlobal("$fetch", fetch);
});

afterEach(() => {
  vi.useRealTimers();
  wrapper?.unmount();
  wrapper = undefined;
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

let wrapper: VueWrapper | undefined;

function mountEditor(issue: Issue | NewIssue = draft(), props = {}) {
  wrapper = mount(IssueEditForm, {
    // IssueEditForm wijzigt velden van het model zelf, zoals de parent met een reactief object.
    props: { modelValue: reactive(issue), dialog: true, ...props },
    global: {
      components: {
        IssueDeleteDialog,
        IssueRemovedImages,
        ...editorComponents,
      },
      stubs: {
        ...uiStubs,
        SlugInput,
        CategorySelect: true,
        TagSelect: true,
      },
    },
  });
  return wrapper;
}

/** De eerste knop met deze tekst: die in het formulier zelf. */
function button(text: string) {
  return wrapper!.findAll("button").find((b) => b.text() === text)!;
}

/** De laatste knop met deze tekst: die in de dialoog onderaan. */
function dialogButton(text: string) {
  return wrapper!.findAll("button").findLast((b) => b.text() === text)!;
}

function titleInput() {
  return wrapper!.findAll("input")[0]!;
}

function slugInput() {
  return wrapper!.get<HTMLInputElement>('input[aria-label="URL-deel"]');
}

async function submit() {
  await wrapper!.get("form").trigger("submit");
  await flushPromises();
}

function lastEmitted(event: string) {
  return wrapper!.emitted(event)?.at(-1);
}

/** Opent de Street View-dialoog en vraagt een preview op voor een link. */
async function fetchStreetView() {
  await button("Street View toevoegen").trigger("click");
  await wrapper!
    .getComponent(EditorStreetViewDialog)
    .get("input")
    .setValue("https://maps.app.goo.gl/test");
  await button("Ophalen").trigger("click");
  await flushPromises();
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

it("verwijdert na het opslaan het origineel van een vervaagde foto", async () => {
  const address = `/api/images/${"a".repeat(64)}`;
  const fetch = vi.fn().mockResolvedValue({ deleted: true });
  vi.stubGlobal("$fetch", fetch);
  update.mockRejectedValueOnce(new Error("offline"));
  mountEditor(existingIssue());
  await titleInput().setValue("Changed");
  useBlurredImages().addOriginal(address);

  await submit();
  expect(fetch).not.toHaveBeenCalled();

  update.mockResolvedValueOnce(existingIssue());
  await submit();
  expect(fetch).toHaveBeenCalledExactlyOnceWith(address, { method: "DELETE" });
});

it("vernieuwt de lock bij elke wijziging", async () => {
  mountEditor(existingIssue());
  expect(refreshLock).not.toHaveBeenCalled();

  await titleInput().setValue("Changed");

  expect(refreshLock).toHaveBeenCalledWith(EXISTING_ID);
});

describe("nieuw onderwerp opslaan", () => {
  beforeEach(() => {
    create.mockResolvedValue({ ...draft(), id: 5, slug: "draft" });
  });

  it("kan pas opslaan na een wijziging", async () => {
    mountEditor();
    expect(button("Opslaan").attributes("disabled")).toBeDefined();

    await titleInput().setValue("Changed");

    expect(button("Opslaan").attributes("disabled")).toBeUndefined();
  });

  it("maakt het onderwerp aan in plaats van het bij te werken", async () => {
    mountEditor();
    await titleInput().setValue("Changed");
    await submit();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Changed", slug: "draft" }),
    );
    expect(update).not.toHaveBeenCalled();
  });

  it("gaat na het opslaan naar de pagina van het nieuwe onderwerp", async () => {
    mountEditor();
    await titleInput().setValue("Changed");
    await submit();
    expect(navigate).toHaveBeenCalledWith("/kaart/draft");
  });

  it("registreert het aanmaken met het nieuwe nummer in de statistieken", async () => {
    mountEditor();
    await titleInput().setValue("Changed");
    await submit();
    expect(trackEvent).toHaveBeenCalledWith(
      "Issue",
      "Created",
      expect.stringContaining("#5"),
    );
  });

  it("maakt bij twee keer snel opslaan één onderwerp aan", async () => {
    mountEditor();
    await titleInput().setValue("Changed");

    const form = wrapper!.get("form");
    await Promise.all([form.trigger("submit"), form.trigger("submit")]);
    await flushPromises();

    expect(create).toHaveBeenCalledTimes(1);
  });

  it("schakelt Opslaan uit zolang het opslaan loopt", async () => {
    create.mockReturnValueOnce(new Promise(() => {}));
    mountEditor();
    await titleInput().setValue("Changed");

    await submit();

    expect(button("Opslaan").attributes("disabled")).toBeDefined();
  });

  it("kan na een mislukte poging opnieuw opslaan", async () => {
    create.mockRejectedValueOnce(new Error("offline"));
    mountEditor();
    await titleInput().setValue("Changed");

    await submit();
    expect(showError).toHaveBeenCalledWith(
      "Onderwerp kon niet worden opgeslagen",
    );
    expect(navigate).not.toHaveBeenCalled();

    await submit();
    expect(create).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith("/kaart/draft");
  });
});

describe("bestaand onderwerp opslaan", () => {
  it("slaat niet op zonder verbinding", async () => {
    mountEditor(existingIssue());
    connected.value = false;
    await submit();
    expect(update).not.toHaveBeenCalled();
  });

  it("werkt het onderwerp bij en sluit de editor", async () => {
    // De slug blijft gelijk aan die in de route, dus er wordt niet genavigeerd.
    update.mockResolvedValueOnce({ slug: "draft" });
    mountEditor(existingIssue());

    await submit();

    expect(update).toHaveBeenCalledWith(
      EXISTING_ID,
      expect.objectContaining({ id: EXISTING_ID }),
    );
    expect(editing.value).toBe(false);
    expect(lastEmitted("update:dialog")).toEqual([false]);
  });

  it("gaat na een nieuwe slug naar het nieuwe adres", async () => {
    update.mockResolvedValueOnce({ slug: "changed" });
    mountEditor(existingIssue(), { navigateOnSlugChange: true });

    await submit();

    expect(navigate).toHaveBeenCalledWith(
      { path: "/kaart/changed", query: {} },
      { replace: true },
    );
  });

  it("laat een ander onderwerp met rust dat tijdens het opslaan is geopend", async () => {
    update.mockImplementationOnce(async () => {
      currentRoute.value = { path: "/kaart/other" };
      return { slug: "changed" };
    });
    mountEditor(existingIssue(), { navigateOnSlugChange: true });

    await submit();

    expect(navigate).not.toHaveBeenCalled();
    expect(editing.value).toBe(true);
  });

  it("houdt de editor open met de wijzigingen als opslaan mislukt", async () => {
    update.mockRejectedValueOnce(new Error("offline"));
    mountEditor(existingIssue());

    await titleInput().setValue("Keep me");
    await submit();

    expect(showError).toHaveBeenCalledWith(
      "Onderwerp kon niet worden opgeslagen",
    );
    expect(editing.value).toBe(true);
    expect(wrapper!.emitted("update:dialog")).toBeUndefined();
    expect(titleInput().element.value).toBe("Keep me");
  });
});

it("behoudt de tekst en meldt het als het onderwerp intussen gewijzigd is", async () => {
  update.mockRejectedValueOnce(
    Object.assign(new Error("Conflict"), { statusCode: 409 }),
  );
  mountEditor(existingIssue());

  await titleInput().setValue("Keep me");
  await submit();

  expect(wrapper!.text()).toContain("Dit onderwerp is intussen gewijzigd");
  expect(showError).not.toHaveBeenCalled();
  expect(editing.value).toBe(true);
  expect(titleInput().element.value).toBe("Keep me");
});

describe("annuleren", () => {
  it("zet het oorspronkelijke onderwerp terug zonder op te slaan", async () => {
    mountEditor();
    await titleInput().setValue("Unsaved");

    await button("Annuleren").trigger("click");

    expect(lastEmitted("update:modelValue")).toEqual([draft()]);
    expect(create).not.toHaveBeenCalled();
  });

  it("verlaat de bewerkmodus", async () => {
    mountEditor();
    await button("Annuleren").trigger("click");
    expect(editing.value).toBe(false);
  });

  it("meldt het annuleren aan de pagina", async () => {
    mountEditor();
    await button("Annuleren").trigger("click");
    expect(wrapper!.emitted("cancel")).toHaveLength(1);
  });
});

describe("verwijderen", () => {
  it("vraagt eerst om bevestiging", async () => {
    mountEditor(existingIssue());
    await button("Verwijderen").trigger("click");
    expect(remove).not.toHaveBeenCalled();
  });

  it("verwijdert na bevestiging en gaat terug naar de kaart", async () => {
    mountEditor(existingIssue());

    await dialogButton("Verwijderen").trigger("click");
    await flushPromises();

    expect(remove).toHaveBeenCalledWith(EXISTING_ID);
    expect(navigate).toHaveBeenCalledWith("/kaart");
  });

  it("meldt dat verwijderen mislukt en blijft op de pagina", async () => {
    remove.mockRejectedValueOnce(new Error("offline"));
    mountEditor(existingIssue());

    await dialogButton("Verwijderen").trigger("click");
    await flushPromises();

    expect(showError).toHaveBeenCalledWith(
      "Onderwerp kon niet worden verwijderd",
    );
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("URL-deel (slug)", () => {
  it("toont het adres van de site vóór het URL-deel", () => {
    mountEditor();
    expect(wrapper!.find(".slug-input-prefix").text()).toBe(`${ORIGIN}/kaart/`);
  });

  it("controleert tijdens het typen nog niet of het URL-deel vrij is", async () => {
    vi.useFakeTimers();
    mountEditor();
    // Alleen input: setValue zou ook change geven, dus het veld verlaten.
    slugInput().element.value = "occupied-2";
    await slugInput().trigger("input");
    await vi.runAllTimersAsync();
    expect(getUniqueSlug).not.toHaveBeenCalled();
  });

  it("vervangt een getypt bezet URL-deel bij verlaten van het veld door een vrij", async () => {
    vi.useFakeTimers();
    // "occupied-2" is bezet; de server stelt "occupied-3" voor.
    getUniqueSlug.mockResolvedValue({ slug: "occupied-3" });
    mountEditor();

    await slugInput().setValue("occupied-2");
    await slugInput().trigger("change");
    await vi.runAllTimersAsync();

    expect(getUniqueSlug).toHaveBeenCalledWith("occupied-2", undefined);
    expect(slugInput().element.value).toBe("occupied-3");
  });

  describe("bij een nieuwe titel", () => {
    beforeEach(() => vi.useFakeTimers());

    it("volgt direct de titel en controleert pas als die even niet verandert", async () => {
      mountEditor(emptyDraft());

      await titleInput().setValue("De Brink op slot");
      await vi.advanceTimersByTimeAsync(TITLE_SETTLE_MS - 1);
      expect(slugInput().element.value).toBe("de-brink-op-slot");
      expect(getUniqueSlug).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      expect(getUniqueSlug).toHaveBeenCalledWith("de-brink-op-slot", undefined);
    });

    it("toont vóór het opslaan een vrij URL-deel als dat van de titel bezet is", async () => {
      getUniqueSlug.mockResolvedValue({ slug: "de-brink-2" });
      mountEditor(emptyDraft());

      await titleInput().setValue("De Brink");
      await vi.advanceTimersByTimeAsync(TITLE_SETTLE_MS);

      expect(slugInput().element.value).toBe("de-brink-2");
    });

    it("blijft de titel volgen na een pauze tijdens het typen", async () => {
      mountEditor(emptyDraft());

      await titleInput().setValue("Gevaarlijke");
      await vi.advanceTimersByTimeAsync(10_000);
      await titleInput().setValue("Gevaarlijke oversteek");

      expect(slugInput().element.value).toBe("gevaarlijke-oversteek");
    });

    it("negeert een laat antwoord voor een eerdere titel", async () => {
      let answer!: (result: { slug: string }) => void;
      getUniqueSlug.mockReturnValueOnce(
        new Promise((resolve) => (answer = resolve)),
      );
      mountEditor(emptyDraft());

      await titleInput().setValue("Brink");
      await vi.advanceTimersByTimeAsync(TITLE_SETTLE_MS);
      await titleInput().setValue("Brink noord");
      answer({ slug: "brink-2" });
      await flushPromises();

      expect(slugInput().element.value).toBe("brink-noord");
    });

    it("meldt dat de controle mislukt", async () => {
      vi.spyOn(console, "error").mockImplementationOnce(() => {});
      getUniqueSlug.mockRejectedValue(new Error("offline"));
      mountEditor(emptyDraft());

      await titleInput().setValue("De Brink");
      await vi.advanceTimersByTimeAsync(TITLE_SETTLE_MS);

      expect(wrapper!.text()).toContain("Slug kon niet gecontroleerd worden.");
    });

    it("controleert na een mislukte controle opnieuw bij het verlaten van het veld", async () => {
      vi.spyOn(console, "error").mockImplementationOnce(() => {});
      getUniqueSlug.mockRejectedValueOnce(new Error("offline"));
      mountEditor(emptyDraft());
      await titleInput().setValue("De Brink");
      await vi.advanceTimersByTimeAsync(TITLE_SETTLE_MS);

      await slugInput().trigger("blur");
      await vi.runAllTimersAsync();

      expect(wrapper!.text()).not.toContain("Slug kon niet");
      expect(getUniqueSlug).toHaveBeenCalledTimes(2);
    });

    it("controleert een vrij URL-deel niet opnieuw bij het verlaten van het veld", async () => {
      mountEditor(emptyDraft());
      await titleInput().setValue("De Brink");
      await vi.advanceTimersByTimeAsync(TITLE_SETTLE_MS);

      await slugInput().trigger("blur");
      await vi.runAllTimersAsync();

      expect(getUniqueSlug).toHaveBeenCalledTimes(1);
    });
  });

  it("past een bestaand URL-deel niet aan als de titel verandert", async () => {
    mountEditor();
    await titleInput().setValue("Nieuwe titel");
    expect(slugInput().element.value).toBe("draft");
  });

  it("maakt op verzoek een nieuw, vrij URL-deel van de titel", async () => {
    vi.useFakeTimers();
    getUniqueSlug.mockResolvedValue({ slug: "nieuwe-titel-2" });
    mountEditor();
    await titleInput().setValue("Nieuwe titel");

    await wrapper!
      .get('button[aria-label="URL opnieuw genereren op basis van de titel"]')
      .trigger("click");
    await vi.runAllTimersAsync();

    expect(slugInput().element.value).toBe("nieuwe-titel-2");
  });
});

describe("spaties in de titel", () => {
  it("laat een spatie aan het eind staan tijdens het typen", async () => {
    mountEditor();
    await titleInput().setValue("Gevaarlijke ");
    expect(wrapper!.props("modelValue").title).toBe("Gevaarlijke ");
  });

  it("haalt spaties aan het begin en eind weg bij het opslaan", async () => {
    mountEditor();
    await titleInput().setValue(" Gevaarlijke oversteek ");
    await submit();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Gevaarlijke oversteek" }),
    );
  });

  it("keurt een titel met alleen spaties af", () => {
    mountEditor();
    const titleField = wrapper!
      .findAllComponents(Field)
      .find((field) => field.props("rules"))!;
    expect(titleField.props("rules")[0]("  ")).toBe("Titel is verplicht");
  });
});

describe("validatie", () => {
  it("vraagt om een locatie als die ontbreekt", () => {
    mountEditor(emptyDraft());
    expect(wrapper!.text()).toContain("Voeg een locatie toe");
  });

  it("de locatieregel keurt een onderwerp zonder locatie af", () => {
    mountEditor(emptyDraft());
    // Na de titel het enige veld met regels.
    const geometryField = wrapper!
      .findAllComponents(Field)
      .filter((field) => field.props("rules"))[1]!;
    expect(geometryField.props("rules")[0]("")).toContain("Voeg een locatie");
  });

  it("slaat een ongeldig formulier niet op", async () => {
    mountEditor(emptyDraft());
    // Het formulier meldt zelf of alle regels kloppen.
    wrapper!.getComponent(Form).vm.$emit("update:modelValue", false);
    await flushPromises();

    await submit();

    expect(create).not.toHaveBeenCalled();
  });
});

describe("Street View toevoegen", () => {
  it("toont de foutmelding van de server bij een ongeldige link", async () => {
    fetch.mockRejectedValueOnce({ data: { message: "Invalid link" } });
    mountEditor();
    await fetchStreetView();
    expect(wrapper!.text()).toContain("Invalid link");
  });

  it("voegt de preview in de omschrijving in zonder op te slaan", async () => {
    fetch.mockResolvedValueOnce(streetViewPreview);
    mountEditor();
    await fetchStreetView();

    await button("Invoegen").trigger("click");
    await flushPromises();

    expect(wrapper!.props("modelValue").description).toContain(
      'class="streetview-embed"',
    );
    expect(create).not.toHaveBeenCalled();
  });
});

describe("verwijderde foto's", () => {
  const PHOTO = "/api/images/aaa";
  const OTHER_PHOTO = "/api/images/bbb";

  /** Opent een bestaand onderwerp waaruit de foto's aaa en bbb zijn gehaald. */
  async function openIssueWithRemovedPhotos() {
    getRemovedImages.mockResolvedValue(["aaa", "bbb"]);
    const issue = reactive(existingIssue());
    mountEditor(issue);
    await flushPromises();
    return issue;
  }

  function shownPhotos() {
    return wrapper!.findAll("img").map((img) => img.attributes("src"));
  }

  it("toont de foto's die uit het onderwerp zijn gehaald", async () => {
    await openIssueWithRemovedPhotos();

    expect(getRemovedImages).toHaveBeenCalledWith(EXISTING_ID);
    expect(shownPhotos()).toEqual([PHOTO, OTHER_PHOTO]);
  });

  it("toont niets als er geen foto's zijn weggehaald", async () => {
    mountEditor(existingIssue());
    await flushPromises();

    expect(wrapper!.text()).not.toContain("Verwijderde foto's");
  });

  it("zoekt bij een nieuw onderwerp niet naar verwijderde foto's", async () => {
    mountEditor(draft());
    await flushPromises();

    expect(getRemovedImages).not.toHaveBeenCalled();
  });

  it("zet een foto terug onderaan de beschrijving", async () => {
    const issue = await openIssueWithRemovedPhotos();

    await button("Terugzetten").trigger("click");

    expect(issue.description).toBe(`text<p><img src="${PHOTO}"></p>`);
    expect(shownPhotos()).toEqual([OTHER_PHOTO]);
  });

  it("kan een teruggezette foto opslaan", async () => {
    await openIssueWithRemovedPhotos();
    expect(button("Opslaan").attributes("disabled")).toBeDefined();

    await button("Terugzetten").trigger("click");

    expect(button("Opslaan").attributes("disabled")).toBeUndefined();
  });

  it("verwijdert een foto definitief na bevestiging", async () => {
    await openIssueWithRemovedPhotos();

    await button("Definitief verwijderen").trigger("click");
    await flushPromises();

    expect(deleteRemovedImage).toHaveBeenCalledWith(EXISTING_ID, "aaa");
    expect(shownPhotos()).toEqual([OTHER_PHOTO]);
  });

  it("verwijdert niets zonder bevestiging", async () => {
    confirmDelete.mockReturnValue(false);
    await openIssueWithRemovedPhotos();

    await button("Definitief verwijderen").trigger("click");
    await flushPromises();

    expect(deleteRemovedImage).not.toHaveBeenCalled();
    expect(shownPhotos()).toEqual([PHOTO, OTHER_PHOTO]);
  });

  it("houdt de foto in de lijst en meldt het als verwijderen mislukt", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    deleteRemovedImage.mockRejectedValue(new Error("offline"));
    await openIssueWithRemovedPhotos();

    await button("Definitief verwijderen").trigger("click");
    await flushPromises();

    expect(shownPhotos()).toEqual([PHOTO, OTHER_PHOTO]);
    expect(showError).toHaveBeenCalledWith("Foto kon niet worden verwijderd");
  });

  it("meldt dat de foto's niet geladen konden worden", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    getRemovedImages.mockRejectedValue(new Error("offline"));
    mountEditor(existingIssue());
    await flushPromises();

    expect(showError).toHaveBeenCalledWith(
      "Verwijderde foto's konden niet worden geladen",
    );
  });
});
