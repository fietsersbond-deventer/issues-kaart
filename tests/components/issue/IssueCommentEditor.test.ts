// @vitest-environment jsdom
//
// IssueCommentEditor: een opmerking schrijven, met de echte EditorStreetViewDialog.
// Mocks: Vuetify, Quill en $fetch.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { defineComponent, ref } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import { editorComponents } from "../../helpers/editor";
import IssueCommentEditor from "../../../app/components/issue/IssueCommentEditor.client.vue";

vi.mock("@vueup/vue-quill", () => ({
  QuillEditor: { name: "QuillEditor", template: "<div />" },
  loadQuill: vi.fn().mockResolvedValue({ register: vi.fn() }),
}));

vi.mock("quill-image-compress", () => ({
  imageCompressor: {},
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

describe("IssueCommentEditor", () => {
  // QuillEditor is gemockt: `ready` geeft een Quill met een lege inhoud en de
  // cursor vooraan; insertEmbed registreert wat er ingevoegd wordt.
  const quill = {
    getModule: () => ({ addHandler: vi.fn() }),
    getLength: () => 0,
    getSelection: () => ({ index: 0, length: 0 }),
    insertEmbed: vi.fn(),
    setSelection: vi.fn(),
    setText: vi.fn(),
  };
  const fetchMock = vi.fn();

  beforeEach(() => {
    quill.insertEmbed.mockReset();
    quill.setText.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("$fetch", fetchMock);
    vi.stubGlobal("useConnectionStatus", () => ({ isConnected: ref(true) }));
  });

  function mountEditor(props: Record<string, unknown> = {}) {
    wrapper = mount(IssueCommentEditor, {
      props: { modelValue: "", ...props },
      global: {
        components: editorComponents,
        stubs: {
          ...stubs,
          QuillEditor: defineComponent({
            emits: ["ready"],
            mounted() {
              this.$emit("ready", quill);
            },
            template: "<div />",
          }),
        },
      },
    });
  }

  function isSubmitDisabled() {
    return button("Plaatsen").attributes("disabled") !== undefined;
  }

  const CONTENT = "<p>Non-empty content</p>";

  it("kan een lege opmerking niet plaatsen", () => {
    mountEditor();

    expect(isSubmitDisabled()).toBe(true);
  });

  it("kan een opmerking met inhoud plaatsen", () => {
    mountEditor({ modelValue: CONTENT });

    expect(isSubmitDisabled()).toBe(false);
  });

  it("kan niet plaatsen terwijl er al iets bezig is", () => {
    mountEditor({ modelValue: CONTENT, loading: true });

    expect(isSubmitDisabled()).toBe(true);
  });

  it("verstuurt de inhoud", async () => {
    mountEditor({ modelValue: CONTENT });

    await button("Plaatsen").trigger("click");

    expect(wrapper.emitted("submit")?.at(-1)).toEqual([CONTENT]);
  });

  it("maakt de editor leeg als de inhoud van buitenaf wordt gewist", async () => {
    mountEditor({ modelValue: CONTENT });

    await wrapper.setProps({ modelValue: "" });

    expect(quill.setText).toHaveBeenCalledWith("");
  });

  it("meldt annuleren", async () => {
    mountEditor({ modelValue: CONTENT, showCancel: true });

    // De dialogen van de editor staan ervoor en hebben dezelfde knop.
    await wrapper
      .findAll("button")
      .findLast((b) => b.text() === "Annuleren")!
      .trigger("click");

    expect(wrapper.emitted("cancel")).toHaveLength(1);
  });

  describe("Street View invoegen", () => {
    const STREET_VIEW_URL = "https://maps.app.goo.gl/street";
    const preview = {
      lat: 52.1,
      lng: 5.1,
      heading: 10,
      pitch: 0,
      fov: 90,
      panoId: "pano123",
      previewDataUrl: "data:image/png;base64,123",
      embedSrc: "https://embed.google.com",
    };

    beforeEach(async () => {
      mountEditor();
      await button("Street View toevoegen").trigger("click");
      await wrapper.findAll("input").at(-1)!.setValue(STREET_VIEW_URL);
      fetchMock.mockResolvedValueOnce(preview);
      await button("Ophalen").trigger("click");
      await flushPromises();
    });

    it("laat de server de Street View-link ontleden", () => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/streetview/parse",
        expect.objectContaining({ body: { url: STREET_VIEW_URL } }),
      );
    });

    it("voegt de Street View in op de plek van de cursor", async () => {
      await button("Invoegen").trigger("click");
      await flushPromises();

      expect(quill.insertEmbed).toHaveBeenCalledWith(
        0,
        "streetviewEmbed",
        preview,
        "user",
      );
    });
  });
});
