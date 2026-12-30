// @vitest-environment jsdom
//
// De Matomo-plugin in de browser. De klok is nep.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref, reactive, effectScope, type Ref } from "vue";
import { vueGlobals } from "../helpers/vue";

beforeEach(() => vueGlobals());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Matomo", () => {
  /** De plugin wacht zo lang na een titelwijziging voordat hij een paginaweergave meldt. */
  const DEBOUNCE_MS = 500;
  let scope: ReturnType<typeof effectScope>;
  let title: Ref<string>;
  let route: { path: string; fullPath: string };

  const pageViews = () =>
    window._paq.filter(([command]) => command === "trackPageView").length;

  beforeEach(async () => {
    vi.useFakeTimers();
    Reflect.deleteProperty(window, "_paq");
    title = ref("Map");
    route = reactive({ path: "/kaart", fullPath: "/kaart" });
    vi.stubGlobal("useTitle", () => ({ currentTitle: title }));
    vi.stubGlobal("useRoute", () => route);
    vi.stubGlobal("useRuntimeConfig", () => ({
      public: { matomo: { siteId: "1" } },
    }));
    const plugin = (await import("../../app/plugins/matomo.client")).default;
    scope = effectScope();
    scope.run(() => plugin());
  });

  afterEach(() => {
    scope.stop();
    vi.useRealTimers();
    document.head
      .querySelectorAll('script[src="/api/profile/script"]')
      .forEach((node) => node.remove());
  });

  it("stelt het site-id in", () => {
    expect(window._paq).toContainEqual(["setSiteId", "1"]);
  });

  it("meldt na de debounce een paginaweergave", async () => {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);

    expect(window._paq).toContainEqual(["trackPageView"]);
  });

  it("meldt geen nieuwe paginaweergave als alleen de titel wijzigt", async () => {
    route.path = route.fullPath = "/kaart/new";
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);
    title.value = "Van Cleef";
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);
    title.value = "Van Cleeffkade 30 km/u";
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);

    expect(pageViews()).toBe(1);
  });

  it("meldt een paginaweergave met de geladen titel bij een nieuw pad", async () => {
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);
    route.path = route.fullPath = "/kaart/171";
    title.value = "Vrijliggend fietspad";
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);

    expect(pageViews()).toBe(2);
    expect(window._paq).toContainEqual([
      "setDocumentTitle",
      "Vrijliggend fietspad",
    ]);
    expect(window._paq).toContainEqual(["setCustomUrl", "/kaart/171"]);
  });

  it("meldt een gebeurtenis via useMatomoTracking", async () => {
    const { useMatomoTracking } =
      await import("../../app/composables/useMatomoTracking");

    useMatomoTracking().trackEvent("Issue", "Created", "Test", 1);

    expect(window._paq.at(-1)).toEqual([
      "trackEvent",
      "Issue",
      "Created",
      "Test",
      1,
    ]);
  });
});
