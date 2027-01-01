// @vitest-environment jsdom
//
// EditorStreetViewDialog: een Street View-link ophalen en invoegen. Mocks: Vuetify en
// $fetch.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { vueGlobals } from "../../helpers/vue";
import { uiStubs } from "../../helpers/ui";
import EditorStreetViewDialog from "../../../app/components/editor/EditorStreetViewDialog.vue";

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

describe("EditorStreetViewDialog", () => {
  const fetchMock = vi.fn();
  const STREET_VIEW_URL = "https://maps.app.goo.gl/success";

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("$fetch", fetchMock);
    wrapper = mount(EditorStreetViewDialog, {
      props: { modelValue: true },
      global: { stubs },
    });
  });

  async function fetchPreview() {
    await wrapper.find("input").setValue(STREET_VIEW_URL);
    await button("Ophalen").trigger("click");
    await flushPromises();
  }

  it("sluit met Annuleren", async () => {
    await button("Annuleren").trigger("click");

    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([false]);
  });

  it("toont de foutmelding van de server als de link niet te verwerken is", async () => {
    fetchMock.mockRejectedValueOnce({ data: { message: "Invalid URL" } });

    await fetchPreview();

    expect(wrapper.text()).toContain("Invalid URL");
  });

  describe("met een geldige link", () => {
    const preview = {
      lat: 52.3,
      lng: 4.9,
      heading: 180,
      pitch: 0,
      fov: 90,
      panoId: "pano999",
      previewDataUrl: "data:image/png;base64,abc",
      embedSrc: "https://maps.google.com/embed",
    };

    beforeEach(async () => {
      fetchMock.mockResolvedValueOnce(preview);
      await fetchPreview();
    });

    it("toont de voorvertoning", () => {
      expect(
        wrapper.get("img.streetview-dialog-preview").attributes("src"),
      ).toBe(preview.previewDataUrl);
    });

    it("geeft de voorvertoning door om in te voegen", async () => {
      await button("Invoegen").trigger("click");

      expect(wrapper.emitted("insert")?.at(-1)).toEqual([preview]);
    });

    it("sluit na invoegen", async () => {
      await button("Invoegen").trigger("click");

      expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([false]);
    });
  });
});
