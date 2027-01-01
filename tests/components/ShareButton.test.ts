// @vitest-environment jsdom
//
// ShareButton: een onderwerp delen of de link kopiëren. Mocks: Vuetify, de snackbar
// (showError, showSuccess en showPersistent zijn mocks) en de browser-API's voor
// delen en klembord.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { defineComponent } from "vue";
import { vueGlobals } from "../helpers/vue";
import { uiStubs } from "../helpers/ui";
import ShareButton from "../../app/components/ShareButton.vue";

const Tooltip = defineComponent({
  props: ["text"],
  template:
    '<span :data-tooltip="text"><slot name="activator" :props="{}" /><slot /></span>',
});

const VIconStub = defineComponent({
  props: ["icon", "color", "size"],
  template: '<i :data-icon="icon"><slot /></i>',
});

const stubs = {
  ...uiStubs,
  VTooltip: Tooltip,
  VIcon: VIconStub,
};

const showError = vi.fn();
const showSuccess = vi.fn();
const showPersistent = vi.fn();
const browserNavigator = window.navigator;
let wrapper: VueWrapper;

enableAutoUnmount(afterEach);

beforeEach(() => {
  showError.mockClear();
  showSuccess.mockClear();
  showPersistent.mockClear();
  vueGlobals();
  vi.stubGlobal("useSnackbar", () => ({
    showError,
    showSuccess,
    showPersistent,
  }));
});

afterEach(() => {
  Reflect.deleteProperty(browserNavigator, "share");
  Reflect.deleteProperty(browserNavigator, "canShare");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Alle meldingen die via de snackbar getoond zijn, van welke soort ook. */
function snackbarMessages() {
  return [showError, showSuccess, showPersistent].flatMap((show) =>
    show.mock.calls.map(([message]) => message),
  );
}

/** De foutmeldingen die via de snackbar getoond zijn. */
function errorMessages() {
  return [showError, showPersistent].flatMap((show) =>
    show.mock.calls.map(([message]) => message),
  );
}

describe("ShareButton", () => {
  // ShareButton gebruikt useShare uit VueUse. Die leest window.navigator zoals
  // die was bij het laden van de module; stubNativeShare zet daar share op.
  // De component zelf leest canShare en clipboard van het globale navigator-
  // object; stubClipboard vervangt dat object.

  function stubNativeShare(share: (data: unknown) => Promise<unknown>) {
    Object.defineProperty(browserNavigator, "share", {
      configurable: true,
      value: share,
    });
    Object.defineProperty(browserNavigator, "canShare", {
      configurable: true,
      value: () => true,
    });
  }

  /** Zonder writeText heeft de browser geen klembord. */
  function stubClipboard(writeText?: (text: string) => Promise<void>) {
    vi.stubGlobal("navigator", {
      canShare: () => true,
      ...(writeText ? { clipboard: { writeText } } : {}),
    });
  }

  async function mountButton(props: { title?: string; url?: string } = {}) {
    wrapper = mount(ShareButton, { props, global: { stubs } });
    await flushPromises();
  }

  async function clickShare() {
    await wrapper.get("button").trigger("click");
    await flushPromises();
  }

  it("heeft een toegankelijk label", async () => {
    await mountButton();

    expect(wrapper.get("button").attributes("aria-label")).toBe(
      "Deel dit onderwerp",
    );
  });

  describe("met het deelvenster van de browser", () => {
    const share = vi.fn();

    beforeEach(() => {
      share.mockReset().mockResolvedValue(undefined);
      stubNativeShare(share);
      vi.spyOn(console, "warn").mockImplementation(() => {});
    });

    it("deelt de titel en de huidige URL", async () => {
      await mountButton({ title: "Crossing" });

      await clickShare();

      expect(share).toHaveBeenCalledWith({
        title: "Crossing",
        url: window.location.href,
      });
    });

    it("toont na delen geen melding", async () => {
      await mountButton();

      await clickShare();

      expect(snackbarMessages()).toEqual([]);
    });

    it("toont geen melding als de gebruiker het delen annuleert", async () => {
      share.mockRejectedValueOnce(new DOMException("Cancelled", "AbortError"));
      await mountButton();

      await clickShare();

      expect(errorMessages()).toEqual([]);
    });

    it("meldt een andere fout blijvend als er ook geen klembord is", async () => {
      share.mockRejectedValueOnce(new Error("Denied"));
      await mountButton();

      await clickShare();

      expect(showPersistent).toHaveBeenCalledWith(
        "Delen mislukt: Error: Denied. URL kopiëren is niet beschikbaar.",
        "error",
      );
    });

    it("schrijft een mislukte deelactie naar de console", async () => {
      const failure = new Error("Denied");
      share.mockRejectedValueOnce(failure);
      await mountButton();

      await clickShare();

      expect(console.warn).toHaveBeenCalledWith(
        "Native sharing failed:",
        failure,
      );
    });

    // Firefox voor Android weigert soms elke volgende deelactie:
    // https://bugzilla.mozilla.org/show_bug.cgi?id=2063832
    describe("als een volgende deelactie mislukt", () => {
      const failure = new DOMException(
        "Share already active",
        "InvalidStateError",
      );
      const writeText = vi.fn();

      beforeEach(async () => {
        share
          .mockResolvedValueOnce(undefined)
          .mockRejectedValueOnce(failure)
          .mockRejectedValueOnce(failure)
          .mockResolvedValueOnce(undefined);
        writeText.mockReset().mockResolvedValue(undefined);
        stubClipboard(writeText);
        await mountButton({
          title: "First",
          url: "https://example.test/first",
        });
        await clickShare();
        await shareNext("Second");
      });

      /** Deelt een volgend onderwerp met deze titel. */
      async function shareNext(title: string) {
        await wrapper.setProps({
          title,
          url: `https://example.test/${title.toLowerCase()}`,
        });
        await clickShare();
      }

      it("probeert eerst te delen met de nieuwe titel en URL", () => {
        expect(share).toHaveBeenNthCalledWith(2, {
          title: "Second",
          url: "https://example.test/second",
        });
      });

      it("kopieert daarna de nieuwe URL", () => {
        expect(writeText).toHaveBeenCalledExactlyOnceWith(
          "https://example.test/second",
        );
      });

      it("meldt dat de URL gekopieerd is", () => {
        expect(showSuccess).toHaveBeenCalledExactlyOnceWith("URL gekopieerd!");
      });

      it("meldt geen fout", () => {
        expect(errorMessages()).toEqual([]);
      });

      it("probeert bij het volgende onderwerp opnieuw eerst te delen", async () => {
        await shareNext("Third");

        expect(share).toHaveBeenCalledTimes(3);
      });

      it("kopieert niet als delen weer lukt", async () => {
        await shareNext("Third"); // mislukt, wordt gekopieerd
        await clickShare(); // lukt

        expect(writeText).toHaveBeenCalledTimes(2);
      });
    });

    describe("als delen en kopiëren allebei mislukken", () => {
      const writeText = vi.fn();

      beforeEach(async () => {
        share.mockRejectedValue(
          new DOMException("Share already active", "InvalidStateError"),
        );
        writeText.mockReset().mockRejectedValue(new Error("Denied"));
        stubClipboard(writeText);
        await mountButton();
        await clickShare();
      });

      it("probeert de huidige URL te kopiëren", () => {
        expect(writeText).toHaveBeenCalledExactlyOnceWith(window.location.href);
      });

      it("meldt beide fouten blijvend", () => {
        expect(showPersistent).toHaveBeenCalledWith(
          "Delen mislukt: InvalidStateError: Share already active. URL kon ook niet worden gekopieerd.",
          "error",
        );
      });

      it("meldt geen succes", () => {
        expect(showSuccess).not.toHaveBeenCalled();
      });
    });
  });

  describe("zonder deelvenster", () => {
    const URL = "https://example.test/onderwerp";

    it("kopieert de URL naar het klembord", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      stubClipboard(writeText);
      await mountButton({ url: URL });

      await clickShare();

      expect(writeText).toHaveBeenCalledWith(URL);
    });

    it("meldt dat de URL gekopieerd is", async () => {
      stubClipboard(vi.fn().mockResolvedValue(undefined));
      await mountButton({ url: URL });

      await clickShare();

      expect(showSuccess).toHaveBeenCalledWith("URL gekopieerd!");
    });

    it("meldt dat de browser geen klembord heeft", async () => {
      stubClipboard();
      await mountButton();

      await clickShare();

      expect(showError).toHaveBeenCalledWith(
        "Browser ondersteunt geen clipboard, kan URL niet kopiëren.",
      );
    });

    it("meldt dat kopiëren mislukt is", async () => {
      stubClipboard(vi.fn().mockRejectedValue(new Error("Denied")));
      await mountButton();

      await clickShare();

      expect(showError).toHaveBeenCalledWith("URL kon niet worden gekopieerd.");
    });
  });
});
