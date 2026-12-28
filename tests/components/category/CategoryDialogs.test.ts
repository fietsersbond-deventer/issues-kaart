// @vitest-environment jsdom
//
// Beheer van categorieën (legenda): het bewerkvenster (CategoryDialog), de
// tabel (CategoryTable) en het verwijdervenster (CategoryDeleteDialog).
//
// Echt: de drie componenten en CategoryColorPicker. Nep: Vuetify (eenvoudige stubs;
// VColorPicker en IconSelector zijn gewone tekstvelden, RichTextEditor een
// <input>) en het tekenen van kaarticonen (iconCanvas): dat geeft
// "data:icon", en bij een fout "data:fallback".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { defineComponent } from "vue";
import CategoryDialog from "../../../app/components/category/CategoryDialog.vue";
import CategoryDeleteDialog from "../../../app/components/category/CategoryDeleteDialog.vue";
import CategoryTable from "../../../app/components/category/CategoryTable.vue";
import { DEFAULT_CATEGORY_COLOR } from "../../../shared/utils/categoryColors";
import { vueGlobals } from "../../helpers/vue";
import { Field, Slot, uiStubs } from "../../helpers/ui";
import type { Legend } from "../../../server/database/schema";

const canvas = vi.hoisted(() => ({
  createIconCanvasDataUrl: vi.fn(),
  createFallbackIconDataUrl: vi.fn(),
}));
vi.mock("../../../app/utils/iconCanvas", () => canvas);

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const ICON_URL = "data:icon";
const FALLBACK_ICON_URL = "data:fallback";

/** Categorie die door één onderwerp ("Crossing") wordt gebruikt. */
const usedCategory = {
  id: 1,
  name: "Routes",
  description: "Safe routes",
  color: "#123456",
  icon: "mdi-bike",
} as Legend;
const unusedCategory = { ...usedCategory, id: 2, name: "Unused" } as Legend;
const usage = {
  [usedCategory.id]: {
    usage_count: 1,
    used_by_issues: [{ id: 4, title: "Crossing" }],
  },
};

// ---------------------------------------------------------------------------
// Mounten en hulpfuncties
// ---------------------------------------------------------------------------

const Tooltip = defineComponent({
  props: ["text"],
  template:
    '<span :data-tooltip="text"><slot name="activator" :props="{}" /><slot /></span>',
});
const stubs = {
  ...uiStubs,
  VTable: Slot,
  VTooltip: Tooltip,
  VIcon: Slot,
  VList: Slot,
  VListItem: Slot,
  VListItemTitle: Slot,
  VChip: Slot,
  VColorPicker: Field,
  IconSelector: Field,
  CategoryIndicator: true,
  RichTextEditor: {
    template:
      '<input type="text" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
    props: ["modelValue"],
    emits: ["update:modelValue"],
    methods: { sanitize: () => {} },
  },
};

let wrapper: VueWrapper;

function buttonLabeled(label: string) {
  return wrapper.findAll("button").find((button) => button.text() === label)!;
}

beforeEach(() => {
  vueGlobals();
  canvas.createIconCanvasDataUrl.mockReset().mockResolvedValue(ICON_URL);
  canvas.createFallbackIconDataUrl.mockReturnValue(FALLBACK_ICON_URL);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("categorievenster", () => {
  async function mountDialog(legend?: Legend) {
    wrapper = mount(CategoryDialog, {
      props: { modelValue: true, legend },
      global: { stubs },
    });
    await flushPromises();
  }

  /** De gegevens van de laatste keer opslaan. */
  async function save() {
    await buttonLabeled("Opslaan").trigger("click");
    await flushPromises();
    return wrapper.emitted("save")?.at(-1)?.[0];
  }

  function nameInput() {
    return wrapper.findAll("input")[0]!;
  }
  function descriptionInput() {
    return wrapper.findAll("input")[1]!;
  }

  it("slaat een nieuwe categorie op met naam, omschrijving en de standaardkleur", async () => {
    await mountDialog();
    await nameInput().setValue("New");
    await descriptionInput().setValue("Description");

    expect(await save()).toMatchObject({
      name: "New",
      description: "Description",
      color: DEFAULT_CATEGORY_COLOR,
    });
  });

  it("toont het kaarticoon van een categorie met icoon", async () => {
    await mountDialog(usedCategory);

    expect(wrapper.get("img").attributes("src")).toBe(ICON_URL);
  });

  it("slaat een vervangend kaarticoon op als het tekenen mislukt", async () => {
    await mountDialog(usedCategory);
    canvas.createIconCanvasDataUrl.mockRejectedValue(
      new Error("canvas unavailable"),
    );

    expect(await save()).toMatchObject({ icon_data_url: FALLBACK_ICON_URL });
  });

  it("sluit met Annuleren", async () => {
    await mountDialog();

    await buttonLabeled("Annuleren").trigger("click");

    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([false]);
  });

  it("maakt het formulier leeg als de categorie wordt weggehaald", async () => {
    await mountDialog(usedCategory);

    await wrapper.setProps({ legend: undefined });

    expect(nameInput().element.value).toBe("");
  });
});

describe("categorietabel", () => {
  beforeEach(() => {
    wrapper = mount(CategoryTable, {
      props: { legends: [usedCategory, unusedCategory], usage },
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
      wrapper.find('[data-tooltip="Dit legenda item wordt gebruikt"]').exists(),
    ).toBe(true);
  });

  it("meldt welke ongebruikte categorie verwijderd moet worden", async () => {
    await deleteButton(1).trigger("click");

    expect(wrapper.emitted("delete")?.[0]?.[0]).toMatchObject({
      id: unusedCategory.id,
    });
  });
});

describe("verwijdervenster", () => {
  function mountDialog(error = "") {
    wrapper = mount(CategoryDeleteDialog, {
      props: { modelValue: true, legend: usedCategory, usage, error },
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

    it("toont de onderwerpen die de categorie gebruiken", () => {
      expect(wrapper.text()).toContain("Crossing");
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
