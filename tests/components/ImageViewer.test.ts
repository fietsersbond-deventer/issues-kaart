// @vitest-environment jsdom
//
// ImageViewer: foto's vergroten en erdoor bladeren. Vuetify is vervangen door eenvoudige stubs.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { ref } from "vue";
import { vueGlobals } from "../helpers/vue";
import { uiStubs } from "../helpers/ui";
import ImageViewer from "../../app/components/ImageViewer.vue";

const stubs = uiStubs;
const mobile = ref(false);
let wrapper: VueWrapper;

enableAutoUnmount(afterEach);

beforeEach(() => {
  vueGlobals();
  mobile.value = false;
  vi.stubGlobal("useVDisplay", () => ({ mobile }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

describe("ImageViewer", () => {
  /** De src van de vergrote foto in de lightbox. */
  function enlargedSrc() {
    return wrapper.get(".dialog-image").attributes("src");
  }

  describe("een foto openen", () => {
    beforeEach(() => {
      // Mock-Image die meteen geladen is, zodat de dialoogbreedte berekend wordt.
      vi.stubGlobal(
        "Image",
        class {
          width = 1000;
          height = 2000;
          onload?: () => void;
          set src(_url: string) {
            this.onload?.();
          }
        },
      );
    });

    function mountViewer() {
      wrapper = mount(ImageViewer, {
        slots: {
          default: '<img src="https://example.test/photo.png"><p>Text</p>',
        },
        global: { stubs },
      });
    }

    it("toont de aangeklikte foto vergroot", async () => {
      mountViewer();

      await wrapper.get("img").trigger("click");

      expect(enlargedSrc()).toContain("photo.png");
    });

    it("opent op mobiel geen vergroting", async () => {
      mobile.value = true;
      mountViewer();

      await wrapper.get("img").trigger("click");

      expect(exists(".dialog-image")).toBe(false);
    });
  });

  describe("bladeren", () => {
    // Vijf afbeeldingen, waarvan er drie in de lightbox komen: a, b en c.
    // De tweede valt buiten de selector en de derde heeft geen src.
    beforeEach(() => {
      wrapper = mount(ImageViewer, {
        props: { selector: "img:not(.skip)" },
        slots: {
          default:
            '<img src="https://example.test/a.png">' +
            '<img class="skip" src="https://example.test/x.png">' +
            "<img>" +
            '<img src="https://example.test/b.png">' +
            '<img src="https://example.test/c.png">',
        },
        global: { stubs },
        attachTo: document.body,
      });
    });

    async function openImage(index: number) {
      await wrapper.findAll("img")[index]!.trigger("click");
    }

    async function pressKey(key: "ArrowLeft" | "ArrowRight") {
      window.dispatchEvent(new KeyboardEvent("keydown", { key }));
      await flushPromises();
    }

    it("opent niet bij een afbeelding zonder src", async () => {
      await openImage(2);

      expect(exists(".dialog-image")).toBe(false);
    });

    it("toont met pijl-rechts de volgende foto", async () => {
      await openImage(3); // b

      await pressKey("ArrowRight");

      expect(enlargedSrc()).toContain("c.png");
    });

    it("begint na de laatste foto weer bij de eerste", async () => {
      await openImage(4); // c

      await pressKey("ArrowRight");

      expect(enlargedSrc()).toContain("a.png");
    });

    it("toont met pijl-links vanaf de eerste foto de laatste", async () => {
      await openImage(0); // a

      await pressKey("ArrowLeft");

      expect(enlargedSrc()).toContain("c.png");
    });

    it("toont met de knop Vorige foto de vorige foto", async () => {
      await openImage(3); // b

      await wrapper.get('[aria-label="Vorige foto"]').trigger("click");

      expect(enlargedSrc()).toContain("a.png");
    });

    it("toont met de knop Volgende foto de volgende foto", async () => {
      await openImage(3); // b

      await wrapper.get('[aria-label="Volgende foto"]').trigger("click");

      expect(enlargedSrc()).toContain("c.png");
    });

    it("houdt de foto vast bij een klik op de vergroting zelf", async () => {
      await openImage(4); // c

      await wrapper.get(".dialog-image").trigger("click");

      expect(enlargedSrc()).toContain("c.png");
    });
  });
});
