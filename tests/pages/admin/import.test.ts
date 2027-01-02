// @vitest-environment jsdom
//
// De importwizard. Echt: de pagina, de stapcomponenten, readImportFile,
// useImportImages en useImportMappings. Mocks: useImportApi en useCategories.
// Opzet: helpers/adminPages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises, type VueWrapper } from "@vue/test-utils";
import { defineComponent, h, shallowRef } from "vue";
import { setupAdminPage, stubs } from "../../helpers/adminPages";
import { Slot } from "../../helpers/ui";
import ImportPage from "../../../app/pages/admin/import/index.vue";
import ImportSourceStep from "../../../app/components/import/ImportSourceStep.vue";
import ImportSettingsStep from "../../../app/components/import/ImportSettingsStep.vue";
import ImportCategoryStep from "../../../app/components/import/ImportCategoryStep.vue";
import ImportConfirmStep from "../../../app/components/import/ImportConfirmStep.vue";
import ImportTagTable from "../../../app/components/import/ImportTagTable.vue";
import ImportValueLabel from "../../../app/components/import/ImportValueLabel.vue";
import CategoryColorPicker from "../../../app/components/category/CategoryColorPicker.vue";
import { readImportFile } from "../../../app/utils/readImportFile";
import { useImportImages } from "../../../app/composables/useImportImages";
import { useImportMappings } from "../../../app/composables/useImportMappings";

setupAdminPage();

let wrapper: VueWrapper;
afterEach(() => wrapper.unmount());

const categories = shallowRef<Record<string, unknown>[]>([]);

function button(text: string) {
  return wrapper.findAll("button").find((b) => b.text().trim() === text)!;
}

describe("importwizard", () => {
  // -------------------------------------------------------------------------
  // Testdata
  // -------------------------------------------------------------------------

  const FILE_NAME = "knelpunten.geojson";
  const IMAGE_URL = "https://img.test/a.png";
  /** Wat de mock-downloadImage teruggeeft voor een gelukte afbeelding. */
  const IMAGE_REFERENCE = "import-image:abc";
  const IMPORT_TAG = "import-20261128-1530";
  /** Paletkleur die het dichtst bij #ff0000 (de kleur in het bestand) ligt. */
  const PALETTE_RED = "#E31E1E";
  const PALETTE_PURPLE = "#9D4EDD";

  /**
   * Twee objecten zoals uit een KML-export: name, description en folder.
   * "Brug" heeft een afbeelding in de beschrijving en een kleur in het bestand.
   */
  const geojson = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {
          name: "Brug",
          description: `Tekst<img src="${IMAGE_URL}">`,
          folder: "Knelpunten",
          // Kleur uit de stijl van het bestand; wordt niet als veld aangeboden.
          "icon-color": "#ff0000",
          urgentie: "Hoog",
        },
        geometry: { type: "Point", coordinates: [6, 52] },
      },
      {
        type: "Feature",
        properties: { name: "Weg", folder: "Routes", urgentie: "" },
        geometry: {
          type: "LineString",
          coordinates: [
            [6, 52],
            [6.1, 52.1],
          ],
        },
      },
    ],
  };

  /** Wat de mock-server na een geslaagde import teruggeeft. */
  const importResult = {
    issues: 2,
    categories: 1,
    tag: IMPORT_TAG,
    issuesWithImage: 1,
    images: 1,
    removedImages: 0,
    newTags: 1,
  };

  // -------------------------------------------------------------------------
  // Mock-onderdelen en hulpfuncties
  // -------------------------------------------------------------------------

  /** VStepper: toont alleen de slot van de huidige stap. */
  const Stepper = defineComponent({
    name: "VStepper",
    props: ["modelValue"],
    setup(props, { slots }) {
      return () => h("div", slots[`item.${props.modelValue}`]?.());
    },
  });
  /** Een invoerveld dat alleen zijn label en foutmelding toont. */
  const Input = (name: string) =>
    defineComponent({
      name,
      props: [
        "modelValue",
        "label",
        "ariaLabel",
        "items",
        "value",
        "disabled",
        "errorMessages",
      ],
      emits: ["update:modelValue"],
      template:
        "<div><span>{{ label }}</span><slot name='label' /><span>{{ errorMessages }}</span></div>",
    });
  const importStubs = {
    ...stubs,
    VStepper: Stepper,
    VFileInput: Input("VFileInput"),
    VSelect: Input("VSelect"),
    VCheckbox: Input("VCheckbox"),
    VCheckboxBtn: Input("VCheckboxBtn"),
    VProgressLinear: true,
    VColorPicker: Input("VColorPicker"),
    TagSelect: Input("TagSelect"),
    VMenu: defineComponent({
      setup(_, { slots }) {
        return () =>
          h("div", [slots.activator?.({ props: {} }), slots.default?.()]);
      },
    }),
    VList: Slot,
    VListItem: defineComponent({
      props: ["title", "subtitle"],
      template: "<div>{{ title }} {{ subtitle }}</div>",
    }),
  };
  const components = {
    ImportSourceStep,
    ImportSettingsStep,
    ImportCategoryStep,
    ImportConfirmStep,
    ImportTagTable,
    ImportValueLabel,
    CategoryColorPicker,
  };
  const navigate = vi.fn();
  const refreshTags = vi.fn(async () => {});
  const downloadImage = vi.fn();
  const importIssues = vi.fn();
  const refreshCategories = vi.fn();

  const TITLE_FIELD = "Gegevensveld voor titel (optioneel)";
  const CATEGORY_FIELD = "Gegevensveld voor categorie (optioneel)";
  const TAG_FIELD = "Gegevensveld voor tags (optioneel)";

  beforeEach(() => {
    vi.stubGlobal("readImportFile", readImportFile);
    vi.stubGlobal("useImportApi", () => ({ downloadImage, importIssues }));
    vi.stubGlobal("useImportImages", useImportImages);
    vi.stubGlobal("useImportMappings", useImportMappings);
    vi.stubGlobal("navigateTo", navigate);
    vi.stubGlobal("useTagsApi", () => ({ refreshTags }));
    vi.stubGlobal("useCategories", () => ({
      categories,
      refresh: refreshCategories,
    }));
    categories.value = [{ id: 1, name: "Routes" }];
    navigate.mockReset();
    refreshTags.mockClear();
    refreshCategories.mockReset();
    downloadImage.mockReset().mockResolvedValue(IMAGE_REFERENCE);
    importIssues.mockReset().mockResolvedValue(importResult);
    wrapper = mount(ImportPage, {
      global: { stubs: importStubs, components },
    });
  });

  /** Kiest een bestand en wacht tot het is ingelezen of een fout geeft. */
  function chooseFile(content: File | File[] | []) {
    wrapper
      .findComponent({ name: "VFileInput" })
      .vm.$emit("update:modelValue", content);
  }

  async function loadFile(collection: object, fileName = FILE_NAME) {
    chooseFile(new File([JSON.stringify(collection)], fileName));
    await vi.waitFor(() => expect(wrapper.text()).toContain("objecten"));
  }

  async function next() {
    await button("Volgende").trigger("click");
    await flushPromises();
  }

  /** Een keuzelijst, gevonden op label of aria-label. */
  function select(label: string) {
    return wrapper
      .findAllComponents({ name: "VSelect" })
      .find((c) => (c.props("label") ?? c.props("ariaLabel")) === label)!;
  }

  async function choose(label: string, value: unknown) {
    select(label).vm.$emit("update:modelValue", value);
    await flushPromises();
  }

  /** Het naamveld van de nieuwe categorie (begint met de waarde uit het bestand). */
  function newCategoryNameInput() {
    return wrapper
      .findAll("input")
      .find((i) => i.element.value === "Knelpunten")!;
  }

  async function toSettingsStep(collection: object = geojson) {
    await loadFile(collection);
    await next();
  }

  /** Naar de categoriestap, met urgentie als veld voor tags. */
  async function toCategoryStep() {
    await toSettingsStep();
    await choose(TAG_FIELD, "urgentie");
    await next();
  }

  /** Knelpunten wordt een nieuwe categorie, Routes de bestaande categorie 1. */
  async function chooseCategories() {
    await choose("Categorie voor Knelpunten", "new");
    await choose("Categorie voor Routes", 1);
  }

  /**
   * Naar de bevestigstap: urgentie "Hoog" krijgt tags, Knelpunten wordt een
   * nieuwe paarse categorie en Routes categorie 1.
   */
  async function toConfirmStep() {
    await toCategoryStep();
    wrapper
      .findAllComponents({ name: "TagSelect" })
      .find((tags) => tags.props("label") === "Tags voor Hoog")!
      .vm.$emit("update:modelValue", ["gevaarlijk", "Nieuw"]);
    await chooseCategories();
    wrapper
      .findComponent({ name: "VColorPicker" })
      .vm.$emit("update:modelValue", PALETTE_PURPLE);
    await next();
  }

  /** Zonder categorieveld: alle objecten gaan naar categorie 1. */
  async function toConfirmStepWithOneCategory() {
    await toSettingsStep();
    await choose(CATEGORY_FIELD, null);
    await next();
    await choose("Categorie voor Alle objecten", 1);
    await next();
  }

  async function runImport() {
    await button("Importeren").trigger("click");
    await flushPromises();
  }

  /** Wat de wizard naar de server stuurde. */
  function importRequest() {
    return importIssues.mock.calls[0]![0];
  }

  // -------------------------------------------------------------------------
  // Tests
  // -------------------------------------------------------------------------

  describe("bestand kiezen", () => {
    it("toont het aantal objecten met een geometrie", async () => {
      await loadFile(geojson);

      expect(wrapper.text()).toContain("2 objecten");
    });

    it("weigert een bestand met een onbekende extensie", async () => {
      chooseFile(new File(["x"], "kaart.csv"));

      await vi.waitFor(() =>
        expect(wrapper.text()).toContain("Kies een .geojson-"),
      );
    });

    it("wist de foutmelding als het bestand wordt weggehaald", async () => {
      chooseFile(new File(["x"], "kaart.csv"));
      await vi.waitFor(() =>
        expect(wrapper.text()).toContain("Kies een .geojson-"),
      );

      chooseFile([]);
      await flushPromises();

      expect(wrapper.text()).not.toContain("Kies een .geojson-");
    });
  });

  describe("instellingen", () => {
    it("kiest het KML-veld name als titel", async () => {
      await toSettingsStep();

      expect(select(TITLE_FIELD).props("modelValue")).toBe("name");
    });

    it("kiest het KML-veld folder als categorie", async () => {
      await toSettingsStep();

      expect(select(CATEGORY_FIELD).props("modelValue")).toBe("folder");
    });

    it("biedt de overige velden aan voor de beschrijving, met een voorbeeldwaarde", async () => {
      await toSettingsStep();

      expect(wrapper.text()).toContain("urgentie — Hoog");
    });

    it("biedt het titelveld niet aan voor de beschrijving", async () => {
      await toSettingsStep();

      expect(wrapper.text()).not.toContain("name — Brug");
    });

    it("haalt een veld uit de beschrijving zodra het de titel wordt", async () => {
      await toSettingsStep();

      await choose(TITLE_FIELD, "urgentie");

      expect(wrapper.text()).not.toContain("urgentie —");
    });

    describe("Google My Maps zonder mappen", () => {
      const point = (name: string, icoon: string, icon: string) => ({
        type: "Feature",
        properties: { name, icoon, icon },
        geometry: { type: "Point", coordinates: [6, 52] },
      });
      const myMaps = {
        type: "FeatureCollection",
        features: [
          point("A", "icon-1899-FF5252", "https://img.test/rood.png"),
          point("B", "icon-ci-2", "https://img.test/eigen.png"),
        ],
      };

      it("kiest het icoon als categorie", async () => {
        await toSettingsStep(myMaps);

        expect(select(CATEGORY_FIELD).props("modelValue")).toBe("icoon");
      });

      it("toont bij elke categoriewaarde het icoon", async () => {
        await toSettingsStep(myMaps);
        await next();

        expect(
          wrapper.findAll(".source-icon").map((img) => img.attributes("src")),
        ).toEqual(["https://img.test/rood.png", "https://img.test/eigen.png"]);
      });
    });
  });

  describe("categorieën en tags", () => {
    it("biedt per waarde van het tagveld een tagkeuze aan", async () => {
      await toCategoryStep();

      const labels = wrapper
        .findAllComponents({ name: "TagSelect" })
        .map((tags) => tags.props("label"));
      expect(labels.sort()).toEqual(["Tags voor (leeg)", "Tags voor Hoog"]);
    });

    it("kiest geen categorie vanzelf en vraagt erom", async () => {
      await toCategoryStep();

      expect(wrapper.text()).toContain('Kies een categorie voor "Knelpunten".');
    });

    it("gaat niet verder zolang niet elke waarde een categorie heeft", async () => {
      await toCategoryStep();

      expect(button("Volgende").attributes("disabled")).toBeDefined();
    });

    it("weigert een nieuwe categorie met de naam van een bestaande", async () => {
      await toCategoryStep();
      await chooseCategories();

      await newCategoryNameInput().setValue("Routes");

      expect(wrapper.text()).toContain('Categorie "Routes" bestaat al');
    });

    it("weigert een nieuwe categorie zonder naam", async () => {
      await toCategoryStep();
      await chooseCategories();

      await newCategoryNameInput().setValue(" ");

      expect(wrapper.text()).toContain("een naam");
    });

    it("toont de kleur uit het bestand", async () => {
      await toCategoryStep();
      await chooseCategories();

      expect(wrapper.get(".source-color").attributes("title")).toBe(
        "Kleur in het bestand: #ff0000",
      );
    });

    it("geeft een nieuwe categorie de paletkleur die het dichtst bij de kleur uit het bestand ligt", async () => {
      await toCategoryStep();
      await chooseCategories();

      expect(
        wrapper.findComponent({ name: "VColorPicker" }).props("modelValue"),
      ).toBe(PALETTE_RED);
    });

    describe("zonder categorieveld", () => {
      beforeEach(async () => {
        await toSettingsStep();
        await choose(CATEGORY_FIELD, null);
        await next();
      });

      it("vraagt één categorie voor alle objecten", () => {
        expect(wrapper.text()).toContain(
          "Kies de categorie voor alle objecten.",
        );
      });

      it("vraagt om minstens één waarde als alles is uitgevinkt", async () => {
        wrapper
          .findComponent({ name: "VCheckboxBtn" })
          .vm.$emit("update:modelValue", false);
        await flushPromises();

        expect(wrapper.text()).toContain("Selecteer minstens één waarde.");
      });
    });
  });

  describe("bevestigen", () => {
    it("downloadt de afbeeldingen uit de beschrijvingen", async () => {
      await toConfirmStep();

      expect(downloadImage).toHaveBeenCalledWith(IMAGE_URL);
    });

    // Samenvatting: 2 objecten, Knelpunten wordt nieuw, 1 afbeelding.
    it.each([
      { summary: "2 onderwerpen" },
      { summary: "1 nieuwe categorieën" },
      { summary: "1 van 1 verwerkt" },
    ])("vat samen: $summary", async ({ summary }) => {
      await toConfirmStep();

      expect(wrapper.text()).toContain(summary);
    });

    describe("met een ongeldige geometrie", () => {
      beforeEach(async () => {
        const invalid = structuredClone(geojson);
        invalid.features[0]!.geometry = {
          type: "Point",
          coordinates: [999, 0],
        };
        await toSettingsStep(invalid);
        await next();
        await choose("Categorie voor Knelpunten", 1);
        await choose("Categorie voor Routes", 1);
        await next();
      });

      it("meldt welk object ongeldig is", () => {
        expect(wrapper.text()).toContain(
          "Object 1: coördinaten zijn geen WGS84",
        );
      });

      it("importeert niet", () => {
        expect(button("Importeren").attributes("disabled")).toBeDefined();
      });
    });

    describe("als een afbeelding niet te downloaden is", () => {
      beforeEach(async () => {
        downloadImage.mockRejectedValue(new Error("HTTP 404"));
        await toConfirmStepWithOneCategory();
      });

      it("meldt hoeveel afbeeldingen mislukt zijn", () => {
        expect(wrapper.text()).toContain("1 mislukt");
      });

      it("toont de mislukte afbeelding met de fout", () => {
        expect(wrapper.text()).toContain(`${IMAGE_URL} HTTP 404`);
      });

      it("importeert niet zonder een besluit over de mislukte afbeelding", () => {
        expect(button("Importeren").attributes("disabled")).toBeDefined();
      });

      it("probeert de afbeelding opnieuw", async () => {
        await button("Opnieuw proberen").trigger("click");
        await flushPromises();

        expect(downloadImage).toHaveBeenCalledTimes(2);
      });

      it("importeert desgewenst zonder de mislukte afbeelding", async () => {
        wrapper
          .findAllComponents({ name: "VCheckbox" })
          .find(
            (c) =>
              c.props("label") === "Importeren zonder de mislukte afbeeldingen",
          )!
          .vm.$emit("update:modelValue", true);
        await flushPromises();

        await runImport();

        expect(importRequest().geojson.features[0].properties.description).toBe(
          "Tekst",
        );
      });
    });
  });

  describe("importeren", () => {
    beforeEach(async () => {
      await toConfirmStep();
      await runImport();
    });

    it("vervangt afbeeldingen in de beschrijving door de opgeslagen versie", () => {
      expect(importRequest().geojson.features[0].properties.description).toBe(
        `Tekst<img src="${IMAGE_REFERENCE}">`,
      );
    });

    it("stuurt de gekozen instellingen mee", () => {
      expect(importRequest().settings).toMatchObject({
        title: "knelpunten",
        titleField: "name",
        categoryField: "folder",
        htmlField: "description",
        tagField: "urgentie",
        fields: ["name", "description", "folder", "urgentie"],
      });
    });

    it("stuurt de gekozen tags per waarde mee", () => {
      expect(importRequest().tagMappings).toEqual({
        Hoog: ["gevaarlijk", "Nieuw"],
      });
    });

    it("stuurt de gekozen categorie per waarde mee", () => {
      expect(importRequest().mappings).toEqual({
        Knelpunten: { name: "Knelpunten", color: PALETTE_PURPLE },
        Routes: { category_id: 1 },
      });
    });

    it("stuurt de bestandsnaam mee", () => {
      expect(importRequest().fileName).toBe(FILE_NAME);
    });

    it("ververst daarna de categorieën", () => {
      expect(refreshCategories).toHaveBeenCalled();
    });

    // Het verslag volgt uit importResult van de mock-server.
    it.each([
      { line: "2 onderwerpen geïmporteerd" },
      { line: "1 nieuwe categorieën" },
      { line: "1 nieuwe tags" },
      { line: "1 onderwerpen met afbeelding, 1 zonder" },
      { line: `de tag ${IMPORT_TAG}` },
    ])("toont in het verslag: $line", ({ line }) => {
      expect(wrapper.text()).toContain(line);
    });

    it("meldt geen overgeslagen afbeeldingen als alles gelukt is", () => {
      expect(wrapper.text()).not.toContain("overgeslagen");
    });

    it("toont de geïmporteerde onderwerpen op de kaart via de importtag", async () => {
      await button("Bekijk op de kaart").trigger("click");
      await flushPromises();

      // Zonder de nieuwe tag in de lijst negeert de kaart het filter.
      expect(refreshTags).toHaveBeenCalled();

      expect(navigate).toHaveBeenCalledWith({
        path: "/",
        query: { tag: IMPORT_TAG },
      });
    });

    it("begint een nieuwe import bij de bestandskeuze", async () => {
      await button("Nieuwe import").trigger("click");

      expect(wrapper.text()).toContain("Kies een GeoJSON-");
    });
  });

  describe("als de server de import weigert", () => {
    beforeEach(async () => {
      importIssues.mockRejectedValueOnce({
        data: { message: "Server weigert" },
      });
      await toConfirmStepWithOneCategory();
      await runImport();
    });

    it("toont de foutmelding van de server", () => {
      expect(wrapper.text()).toContain("Server weigert");
    });

    it("kan terug naar de categoriestap", async () => {
      await button("Vorige").trigger("click");

      expect(wrapper.text()).toContain("Kies de categorie");
    });
  });
});
