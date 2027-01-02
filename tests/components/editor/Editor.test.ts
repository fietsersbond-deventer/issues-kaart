// @vitest-environment jsdom
//
// Editor: de gezamenlijke Quill-editor. Echt: de component en het opschonen van
// HTML. Mocks: Vuetify en Quill; `quill` onthoudt alleen de aanroepen, en
// `leaveEditor` doet alsof de gebruiker de editor verlaat.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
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
/** Vervangt het tekenvenster; de e2e-test veegt echt. */
const EditorBlurDialog = {
  name: "EditorBlurDialog",
  props: ["src"],
  emits: ["blurred", "update:src"],
  template: "<div />",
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
    global: {
      stubs: {
        ...uiStubs,
        VMenu: {
          props: ["modelValue"],
          template: '<div v-if="modelValue"><slot /></div>',
        },
        VList: { template: "<div><slot /></div>" },
        VListItem: {
          props: ["title"],
          template: "<button>{{ title }}</button>",
        },
        EditorBlurDialog,
      },
    },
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

describe("een foto vervagen", () => {
  const HASH = "a".repeat(64);
  const STORED = `/api/images/${HASH}`;
  const BLURRED = "data:image/jpeg;base64,bmlldXc=";

  /** Klikt in de editor op een element met deze HTML. */
  async function clickInEditor(html: string) {
    const element = quillEditor().element;
    element.innerHTML = html;
    element
      .querySelector("img")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await wrapper.vm.$nextTick();
  }

  function blurButton() {
    return wrapper
      .findAll("button")
      .find((b) => b.text() === "Gezicht of kenteken vervagen");
  }

  it("vervangt de foto overal in de tekst en verwijdert het origineel na het opslaan", async () => {
    const fetch = vi.fn().mockResolvedValue({ deleted: true });
    vi.stubGlobal("$fetch", fetch);
    const html = `<p><img src="${STORED}"></p>`;
    mountEditor({ modelValue: html + html });
    expect(wrapper.text()).toContain("Klik op de foto om het te vervagen");

    await clickInEditor(html);
    await blurButton()!.trigger("click");
    const dialog = wrapper.getComponent(EditorBlurDialog);
    expect(dialog.props("src")).toBe(STORED);
    dialog.vm.$emit("blurred", BLURRED);
    await flushPromises();

    const blurred = `<p><img src="${BLURRED}"></p>`;
    expect(shownContent()).toBe(blurred + blurred);
    expect(fetch).not.toHaveBeenCalled();

    await useBlurredImages().deleteOriginals();
    expect(fetch).toHaveBeenCalledExactlyOnceWith(STORED, { method: "DELETE" });
  });

  it.each([
    {
      name: "van een andere site",
      html: '<img src="https://example.test/foto.jpg">',
    },
    {
      name: "van Street View",
      html: `<div class="streetview-embed"><img src="${STORED}"></div>`,
    },
  ])("kan niet bij een foto $name", async ({ html }) => {
    mountEditor({ modelValue: html });

    await clickInEditor(html);

    expect(blurButton()).toBeUndefined();
    expect(wrapper.text()).not.toContain("Klik op de foto om het te vervagen");
  });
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
