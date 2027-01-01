// @vitest-environment jsdom
//
// Editor: de gezamenlijke Quill-editor. Echt: de component en het opschonen van
// HTML. Mocks: Vuetify en Quill; `quill` onthoudt alleen de aanroepen, en
// `leaveEditor` doet alsof de gebruiker de editor verlaat.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import Editor from "../../../app/components/editor/Editor.vue";
import { sanitizeDescriptionOptions } from "../../../shared/utils/sanitizeDescriptionOptions";

vi.mock("@vueup/vue-quill", () => ({
  QuillEditor: {
    name: "QuillEditor",
    props: ["content", "toolbar"],
    emits: ["update:content", "blur", "ready"],
    template: "<div />",
  },
  loadQuill: vi.fn().mockResolvedValue({ register: vi.fn() }),
}));

const quill = {
  root: document.createElement("div"),
  getModule: () => ({ addHandler: vi.fn() }),
  setText: vi.fn(),
};
let wrapper: VueWrapper;

beforeEach(() => {
  vueGlobals();
  quill.setText.mockClear();
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
});

function mountEditor(props: Record<string, unknown>) {
  wrapper = mount(Editor, {
    props: {
      ...props,
      "onUpdate:modelValue": (modelValue: string | undefined) =>
        wrapper.setProps({ modelValue }),
    },
    global: { stubs: uiStubs },
  });
  quillEditor().vm.$emit("ready", quill);
}

function quillEditor() {
  return wrapper.getComponent({ name: "QuillEditor" });
}

async function leaveEditor() {
  quillEditor().vm.$emit("blur");
  await wrapper.vm.$nextTick();
}

/** De inhoud die de gebruiker nu in de editor ziet. */
function shownContent() {
  return quillEditor().props("content");
}

it("geeft de editor een toegankelijk label", () => {
  mountEditor({ modelValue: "", ariaLabel: "Omschrijving" });

  expect(quill.root.getAttribute("aria-label")).toBe("Omschrijving");
});

it("laat links en afbeeldingen standaard staan, maar verwijdert scripts", async () => {
  const allowed =
    '<p><a href="https://example.test">Link</a><img src="https://example.test/foto.jpg" /></p>';
  mountEditor({ modelValue: `${allowed}<script>alert(1)</script>` });

  await leaveEditor();

  expect(shownContent()).toBe(allowed);
});

it("laat het adres van een opgeslagen foto ongewijzigd", async () => {
  const html = `<p>Tekst</p><img src="/api/images/${"a".repeat(64)}" />`;
  mountEditor({ modelValue: html });

  await leaveEditor();

  expect(shownContent()).toBe(html);
});

describe("met de regels voor omschrijvingen", () => {
  const sanitizeOptions = sanitizeDescriptionOptions;

  it.each([
    {
      name: "een link",
      html: '<p><a href="https://example.test">Tekst</a></p>',
    },
    { name: "een afbeelding", html: '<p>Tekst<img src="foto.jpg"></p>' },
    { name: "een script", html: "<p>Tekst<script>alert(1)</script></p>" },
  ])("verwijdert $name meteen bij het verlaten", async ({ html }) => {
    mountEditor({ modelValue: html, sanitizeOptions });

    await leaveEditor();

    expect(shownContent()).toBe("<p>Tekst</p>");
  });

  it("behoudt koppen, vet en cursief", async () => {
    const html = "<h3>Kop</h3><p><strong>Vet</strong> en <em>cursief</em></p>";
    mountEditor({ modelValue: html, sanitizeOptions });

    await leaveEditor();

    expect(shownContent()).toBe(html);
  });

  it("maakt de editor leeg als er na het opschonen niets overblijft", async () => {
    mountEditor({ modelValue: '<img src="foto.jpg">', sanitizeOptions });

    await leaveEditor();

    expect(quill.setText).toHaveBeenCalledWith("");
  });
});
