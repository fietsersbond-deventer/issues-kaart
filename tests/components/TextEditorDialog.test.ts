// @vitest-environment jsdom
//
// TextEditorDialog: een tekst van de site bewerken. Mocks: Vuetify, Quill en het
// opslaan van teksten.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { vueGlobals } from "../helpers/vue";
import { Field, uiStubs } from "../helpers/ui";
import { editorComponents } from "../helpers/editor";
import TextEditor from "../../app/components/TextEditorDialog.client.vue";

vi.mock("@vueup/vue-quill", () => ({
  QuillEditor: { name: "QuillEditor", template: "<div />" },
  loadQuill: vi.fn().mockResolvedValue({ register: vi.fn() }),
}));

const stubs = uiStubs;
let wrapper: VueWrapper;

enableAutoUnmount(afterEach);

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function button(text: string) {
  return wrapper.findAll("button").find((b) => b.text().trim() === text)!;
}

describe("TextEditorDialog", () => {
  const updateText = vi.fn();

  beforeEach(async () => {
    updateText.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("useTexts", () => ({ updateText }));
    wrapper = mount(TextEditor, {
      props: {
        modelValue: true,
        entry: { key: "header", text: "Old", text_type: "plain" },
      },
      global: {
        components: editorComponents,
        stubs: { ...stubs, VTextarea: Field },
      },
    });
    await wrapper.get("input").setValue("New");
  });

  async function save() {
    await button("Opslaan").trigger("click");
    await flushPromises();
  }

  it("slaat de gewijzigde tekst op onder de sleutel", async () => {
    await save();

    expect(updateText).toHaveBeenCalledWith("header", "New");
  });

  it("meldt dat de tekst is opgeslagen", async () => {
    await save();

    expect(wrapper.emitted("saved")).toHaveLength(1);
  });

  it("toont een foutmelding als opslaan mislukt", async () => {
    updateText.mockRejectedValueOnce(new Error("offline"));

    await save();

    expect(wrapper.text()).toContain("De tekst kon niet worden opgeslagen");
  });

  it("meldt na een mislukte poging niets als opgeslagen", async () => {
    updateText.mockRejectedValueOnce(new Error("offline"));

    await save();

    expect(wrapper.emitted("saved")).toBeUndefined();
  });

  it("sluit met Annuleren", async () => {
    await button("Annuleren").trigger("click");

    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([false]);
  });

  it("slaat opgemaakte tekst uit de editor op", async () => {
    await wrapper.setProps({
      entry: { key: "intro", text: "<p>Old</p>", text_type: "rich" },
    });
    wrapper
      .getComponent({ name: "QuillEditor" })
      .vm.$emit("update:content", "<p>New</p>");

    await save();

    expect(updateText).toHaveBeenCalledWith("intro", "<p>New</p>");
  });
});
