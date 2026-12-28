// @vitest-environment jsdom
//
// EditorLinkDialog: een onderwerp zoeken of een adres plakken en er een link van maken.
// Nep: Vuetify, Quill en $fetch.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { defineComponent } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import EditorLinkDialog from "../../../app/components/editor/EditorLinkDialog.vue";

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

describe("EditorLinkDialog", () => {
  // Quill is nep: `clickLink` is de handler die de dialoog voor de linkknop
  // registreert; de overige methodes onthouden alleen de aanroep.
  const fetchMock = vi.fn();
  let clickLink: (value: boolean) => void;
  let selection: { index: number; length: number };
  const quill = {
    getModule: () => ({
      addHandler: (_format: string, handler: typeof clickLink) => {
        clickLink = handler;
      },
    }),
    getSelection: () => selection,
    getText: (index: number, length: number) =>
      "Zie de brug".slice(index, index + length),
    format: vi.fn(),
    formatText: vi.fn(),
    insertText: vi.fn(),
    setSelection: vi.fn(),
  };
  const ListItem = defineComponent({
    props: ["title"],
    template: '<button class="match">{{ title }}</button>',
  });

  beforeEach(() => {
    vi.clearAllMocks();
    selection = { index: 4, length: 0 };
    fetchMock.mockReset().mockResolvedValue([
      { id: 12, title: "Brug over de IJssel" },
      { id: 13, title: "Kruising bij de brug" },
    ]);
    vi.stubGlobal("$fetch", fetchMock);
    wrapper = mount(EditorLinkDialog, {
      props: { quill: quill as never },
      global: { stubs: { ...stubs, VList: Slot, VListItem: ListItem } },
    });
  });

  async function openAndType(text?: string) {
    clickLink(true);
    await flushPromises();
    if (text !== undefined) await wrapper.get("input").setValue(text);
  }

  const matchTitles = () => wrapper.findAll(".match").map((m) => m.text());

  it("zoekt op titel, ongeacht hoofdletters en woordvolgorde", async () => {
    await openAndType("BRUG kruising");

    expect(matchTitles()).toEqual(["Kruising bij de brug"]);
  });

  it("voegt zonder selectie de titel in, met een link op id", async () => {
    await openAndType("ijssel");
    await wrapper.get(".match").trigger("click");

    expect(quill.insertText).toHaveBeenCalledExactlyOnceWith(
      4,
      "Brug over de IJssel",
      "link",
      "/kaart/12",
      "user",
    );
  });

  it("zoekt op de geselecteerde tekst en maakt daar een link van", async () => {
    selection = { index: 7, length: 4 };
    await openAndType();
    await wrapper.get(".match").trigger("click");

    expect(quill.formatText).toHaveBeenCalledExactlyOnceWith(
      7,
      4,
      "link",
      "/kaart/12",
      "user",
    );
  });

  it.each([
    ["12", "12"],
    ["/kaart/12", "/kaart/12"],
    ["https://example.test/a", "https://example.test/a"],
    ["www.example.nl/pad", "https://www.example.nl/pad"],
    ["info@example.nl", "mailto:info@example.nl"],
    ["mailto:info@example.nl", "mailto:info@example.nl"],
  ])("maakt van '%s' een link naar '%s'", async (text, href) => {
    await openAndType(text);
    await button("Link toevoegen").trigger("click");

    expect(quill.insertText).toHaveBeenCalledWith(
      4,
      text,
      "link",
      href,
      "user",
    );
  });

  it.each(["brug", "de brug", "javascript:alert(1)"])(
    "voegt '%s' niet als adres toe",
    async (text) => {
      await openAndType(text);

      expect(button("Link toevoegen").attributes("disabled")).toBeDefined();
    },
  );

  it("meldt dat er geen onderwerpen gevonden zijn", async () => {
    await openAndType("tunnel");

    expect(wrapper.text()).toContain("Geen onderwerpen gevonden");
  });

  it("laat een link plakken als de onderwerpen niet laden", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    await openAndType("https://example.test");

    expect(wrapper.text()).toContain("konden niet worden geladen");
    expect(button("Link toevoegen").attributes("disabled")).toBeUndefined();
  });

  it("haalt een bestaande link weg zonder de dialoog te openen", () => {
    clickLink(false);

    expect(quill.format).toHaveBeenCalledWith("link", false, "user");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
