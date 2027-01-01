// @vitest-environment jsdom
//
// Het bewerkvenster van een categorie. Echt is ook CategoryColorPicker.
// Mocks: Vuetify (eenvoudige stubs; VColorPicker en IconSelector zijn gewone
// tekstvelden, Editor een <input>) en het tekenen van kaarticonen (iconCanvas):
// dat geeft "data:icon", en bij een fout "data:fallback".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import CategoryDialog from "../../../app/components/category/CategoryDialog.vue";
import CategoryColorPicker from "../../../app/components/category/CategoryColorPicker.vue";
import { DEFAULT_CATEGORY_COLOR } from "../../../shared/utils/categoryColors";
import { vueGlobals } from "../../helpers/vue";
import { stubs, usedCategory } from "../../helpers/category";
import type { Category } from "../../../shared/types/Category";

const canvas = vi.hoisted(() => ({
  createIconCanvasDataUrl: vi.fn(),
  createFallbackIconDataUrl: vi.fn(),
}));

vi.mock("../../../app/utils/iconCanvas", () => canvas);

const ICON_URL = "data:icon";

const FALLBACK_ICON_URL = "data:fallback";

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

describe("categorievenster", () => {
  async function mountDialog(category?: Category) {
    wrapper = mount(CategoryDialog, {
      props: { modelValue: true, category },
      global: { components: { CategoryColorPicker }, stubs },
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

    await wrapper.setProps({ category: undefined });

    expect(nameInput().element.value).toBe("");
  });
});
