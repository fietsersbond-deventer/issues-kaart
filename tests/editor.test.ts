// @vitest-environment jsdom
//
// Tests voor het bewerkformulier van een onderwerp (EditForm.client.vue) met
// de echte SlugEditor, useIssueSlug, StreetViewDialog en IssueDeleteDialog.
//
// Nep zijn:
// - de Vuetify-componenten: eenvoudige HTML-stubs uit helpers/ui; dialogen
//   zijn daardoor altijd zichtbaar (de bevestigknop staat onderaan de pagina);
// - de Quill-editor en de tag- en categoriekeuze: lege stubs;
// - useIssuesMethods: create/update/remove onthouden alleen de aanroep;
//   getUniqueSlug geeft standaard de gevraagde slug terug (die is vrij);
// - verbinding en locks: verbonden zolang `connected` waar is, nooit gelockt;
// - navigateTo, useMatomoTracking en $fetch onthouden alleen de aanroep;
// - de pagina draait op https://issues.example.test, route /kaart/draft;
// - ingelogd als "Tester" met token "Bearer token".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { computed, defineComponent, reactive, ref } from "vue";
import { vueGlobals } from "./helpers/vue";
import { Field, Form, uiStubs } from "./helpers/ui";
import type { Issue, NewIssue } from "../shared/types/Issue";
import EditForm from "../app/components/EditForm.client.vue";
import { useIssueSlug } from "../app/composables/useIssueSlug";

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
const TITLE_SETTLE_MS = 2000;

/** Een nieuw onderwerp met titel, slug, omschrijving, categorie en locatie. */
const draft = (): NewIssue => ({
  title: "Draft",
  slug: "draft",
  description: "text",
  tags: [],
  legend_id: 1,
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
// Nep-Nuxt
// ---------------------------------------------------------------------------

const update = vi.fn();
const create = vi.fn();
const remove = vi.fn();
const getUniqueSlug = vi.fn();
const navigate = vi.fn();
const trackEvent = vi.fn();
const fetch = vi.fn();
const editing = ref(true);
const connected = ref(true);

beforeEach(() => {
  vueGlobals();
  vi.clearAllMocks();
  getUniqueSlug.mockImplementation(async (slug: string) => ({ slug }));
  editing.value = true;
  connected.value = true;
  vi.stubGlobal("useIssuesMethods", () => ({
    update,
    create,
    getUniqueSlug,
    remove,
  }));
  vi.stubGlobal("useIssueEditLock", vi.fn());
  vi.stubGlobal("useIssueEditAvailability", () => ({
    isConnected: computed(() => connected.value),
    isLockedByOther: computed(() => false),
    canEdit: computed(() => connected.value),
  }));
  vi.stubGlobal("useIssueSlug", useIssueSlug);
  vi.stubGlobal("storeToRefs", (value: unknown) => value);
  vi.stubGlobal("useCategories", () => ({ categories: ref([]) }));
  vi.stubGlobal("useIsEditing", () => ({ isEditing: editing }));
  vi.stubGlobal("useConnectionStatus", () => ({ isConnected: connected }));
  vi.stubGlobal("useMatomoTracking", () => ({ trackEvent }));
  vi.stubGlobal("useAuth", () => ({
    data: ref({ name: "Tester" }),
    token: ref("Bearer token"),
  }));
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

function mountEditor(
  issue: Issue | NewIssue = draft(),
  errorHandler?: () => void,
) {
  wrapper = mount(EditForm, {
    // EditForm wijzigt velden van het model zelf, zoals de parent met een reactief object.
    props: { modelValue: reactive(issue), dialog: true },
    global: {
      stubs: {
        ...uiStubs,
        CategorySelect: true,
        TagSelect: true,
        QuillEditor: defineComponent({
          methods: { getQuill: () => null },
          template: "<div />",
        }),
      },
      config: errorHandler ? { errorHandler } : {},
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
    .findAll("input")
    .at(-1)!
    .setValue("https://maps.app.goo.gl/test");
  await button("Ophalen").trigger("click");
  await flushPromises();
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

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

  it("houdt de editor open met de wijzigingen als opslaan mislukt", async () => {
    const errorHandler = vi.fn();
    update.mockRejectedValueOnce(new Error("offline"));
    mountEditor(existingIssue(), errorHandler);

    await titleInput().setValue("Keep me");
    await submit();

    expect(errorHandler).toHaveBeenCalled();
    expect(editing.value).toBe(true);
    expect(wrapper!.emitted("update:dialog")).toBeUndefined();
    expect(titleInput().element.value).toBe("Keep me");
  });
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
});

describe("URL-deel (slug)", () => {
  it("toont het adres van de site vóór het URL-deel", () => {
    mountEditor();
    expect(wrapper!.find(".issue-url-prefix").text()).toBe(`${ORIGIN}/kaart/`);
  });

  it("controleert tijdens het typen nog niet of het URL-deel vrij is", async () => {
    mountEditor();
    await slugInput().setValue("occupied-2");
    expect(getUniqueSlug).not.toHaveBeenCalled();
  });

  it("vervangt bij verlaten van het veld een bezet URL-deel door een vrij", async () => {
    // "occupied-2" is bezet; de server stelt "occupied-3" voor.
    getUniqueSlug.mockImplementation(async (slug: string) => ({
      slug: slug === "occupied-2" ? "occupied-3" : slug,
    }));
    mountEditor();

    await slugInput().setValue("occupied-2");
    await slugInput().trigger("blur");
    await flushPromises();

    expect(getUniqueSlug).toHaveBeenCalledWith("occupied-2", undefined);
    expect(slugInput().element.value).toBe("occupied-3");
  });

  describe("bij een nieuwe titel", () => {
    beforeEach(() => vi.useFakeTimers());

    it("wacht met het URL-deel tot de titel even niet verandert", async () => {
      mountEditor(emptyDraft());

      await titleInput().setValue("De Brink op slot");
      await vi.advanceTimersByTimeAsync(TITLE_SETTLE_MS - 1);

      expect(slugInput().element.value).toBe("");
      expect(getUniqueSlug).not.toHaveBeenCalled();
      expect(wrapper!.text()).toContain("Wachten tot de titel compleet is");
    });

    it("maakt het URL-deel van de titel als die even niet verandert", async () => {
      mountEditor(emptyDraft());

      await titleInput().setValue("De Brink op slot");
      await vi.advanceTimersByTimeAsync(TITLE_SETTLE_MS);
      await flushPromises();

      expect(getUniqueSlug).toHaveBeenCalledWith("de-brink-op-slot", undefined);
      expect(slugInput().element.value).toBe("de-brink-op-slot");
    });
  });

  it("maakt het URL-deel direct als het titelveld de focus verliest", async () => {
    mountEditor(emptyDraft());

    await titleInput().setValue("De Brink op slot");
    wrapper!.findAllComponents(Field)[0]!.vm.$emit("blur");
    await flushPromises();

    expect(getUniqueSlug).toHaveBeenCalledWith("de-brink-op-slot", undefined);
    expect(slugInput().element.value).toBe("de-brink-op-slot");
  });

  it("past een bestaand URL-deel niet aan als de titel verandert", async () => {
    mountEditor();
    await titleInput().setValue("Nieuwe titel");
    expect(slugInput().element.value).toBe("draft");
  });

  it("maakt op verzoek een nieuw URL-deel van de huidige titel", async () => {
    // "nieuwe-titel" is bezet; de server stelt "nieuwe-titel-2" voor.
    getUniqueSlug.mockImplementation(async (slug: string) => ({
      slug: `${slug}-2`,
    }));
    mountEditor();
    await titleInput().setValue("Nieuwe titel");

    await wrapper!
      .get('button[aria-label="URL opnieuw genereren op basis van de titel"]')
      .trigger("click");
    await flushPromises();

    expect(getUniqueSlug).toHaveBeenCalledWith("nieuwe-titel", undefined);
    expect(slugInput().element.value).toBe("nieuwe-titel-2");
  });
});

describe("validatie", () => {
  it("vraagt om een locatie als die ontbreekt", () => {
    mountEditor(emptyDraft());
    expect(wrapper!.text()).toContain("Voeg een locatie toe");
  });

  it("de locatieregel keurt een onderwerp zonder locatie af", () => {
    mountEditor(emptyDraft());
    const geometryField = wrapper!.findAllComponents(Field)[1]!;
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

  it("haalt de preview op met de inlogtoken", async () => {
    fetch.mockResolvedValueOnce(streetViewPreview);
    mountEditor();
    await fetchStreetView();
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/streetview/parse",
      expect.objectContaining({ headers: { Authorization: "Bearer token" } }),
    );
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
