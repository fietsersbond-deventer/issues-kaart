// @vitest-environment jsdom
//
// De viewportbreedte voor de eerste render op de server, en onthouden in de browser.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref, effectScope } from "vue";
import { vueGlobals } from "../helpers/vue";
import type { ModuleRuntimeHooks } from "vuetify-nuxt-module";

beforeEach(() => vueGlobals());

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const DESKTOP_WIDTH = 1280;

describe("viewportbreedte voor de eerste render op de server", () => {
  type ViewportHook = ModuleRuntimeHooks["vuetify:ssr-client-hints"];
  type ViewportOptions = Parameters<ViewportHook>[0];

  const FIREFOX_DESKTOP =
    "Mozilla/5.0 (X11; Linux x86_64; rv:159.0) Gecko/20100101 Firefox/159.0";
  const FIREFOX_PHONE =
    "Mozilla/5.0 (Android 17; Mobile; rv:159.0) Gecko/159.0 Firefox/159.0";
  const FIREFOX_TABLET =
    "Mozilla/5.0 (Android 17; Tablet; rv:159.0) Gecko/159.0 Firefox/159.0";
  /** Standaardbreedte als niets bekend is: 390 voor een telefoon, anders 1280. */
  const PHONE_WIDTH = 390;

  /**
   * Draait de plugin met deze browser, cookie en client hint, en geeft de
   * opties terug zoals de plugin ze aan Vuetify doorgeeft.
   */
  async function serverRender({
    agent,
    cookie = null,
    hint = undefined,
  }: {
    agent: string;
    cookie?: unknown;
    hint?: number;
  }) {
    vi.stubGlobal("defineNuxtPlugin", <T>(plugin: T) => plugin);
    vi.stubGlobal("useCookie", () => ref(cookie));
    vi.stubGlobal("useRequestHeaders", () => ({ "user-agent": agent }));
    const plugin = (await import("../../app/plugins/viewport")).default;
    let applyViewport: ViewportHook | undefined;
    const hook = (name: string, callback: ViewportHook) => {
      if (name === "vuetify:ssr-client-hints") applyViewport = callback;
    };
    const options: ViewportOptions = {
      vuetifyOptions: { ssr: true },
      ssrClientHints: {
        viewportWidth: hint,
        firstRequest: true,
        prefersColorSchemeAvailable: false,
        prefersReducedMotionAvailable: false,
        viewportHeightAvailable: false,
        viewportWidthAvailable: false,
        devicePixelRatioAvailable: false,
      },
      ssrClientHintsConfiguration: { viewportSize: true },
    };
    const scope = effectScope();
    try {
      scope.run(() => plugin({ hook } as never));
      applyViewport!(options);
    } finally {
      scope.stop();
    }
    return options;
  }

  // Volgorde: de client hint, dan een geldige cookie, dan de browser.
  it.each([
    {
      situation: "desktopbrowser zonder cookie",
      agent: FIREFOX_DESKTOP,
      expected: DESKTOP_WIDTH,
    },
    {
      situation: "telefoon zonder cookie",
      agent: FIREFOX_PHONE,
      expected: PHONE_WIDTH,
    },
    {
      situation: "tablet zonder cookie",
      agent: FIREFOX_TABLET,
      expected: DESKTOP_WIDTH,
    },
    {
      situation: "desktop met cookie 480",
      agent: "Desktop",
      cookie: 480,
      expected: 480,
    },
    {
      situation: "telefoon met cookie 1440",
      agent: "Mobile",
      cookie: 1440,
      expected: 1440,
    },
    {
      situation: "client hint 1200 naast cookie 480",
      agent: "Mobile",
      cookie: 480,
      hint: 1200,
      expected: 1200,
    },
  ])(
    "kiest $expected px voor een $situation",
    async ({ expected, ...request }) => {
      const options = await serverRender(request);

      expect(options.ssrClientHints.viewportWidth).toBe(expected);
    },
  );

  // Alleen een positief geheel getal is een bruikbare cookie.
  it.each([
    { cookie: 0 },
    { cookie: -1 },
    { cookie: "480" },
    { cookie: {} },
    { cookie: null },
  ])(
    "negeert cookie $cookie en kiest de desktopbreedte",
    async ({ cookie }) => {
      const options = await serverRender({ agent: "Desktop", cookie });

      expect(options.ssrClientHints.viewportWidth).toBe(DESKTOP_WIDTH);
    },
  );

  it("geeft de gekozen breedte ook aan Vuetify", async () => {
    const options = await serverRender({ agent: "Desktop", cookie: 480 });

    expect(options.vuetifyOptions.ssr).toMatchObject({ clientWidth: 480 });
  });
});

describe("viewportbreedte onthouden in de browser", () => {
  const cookie = ref<number | null>(null);
  let appMounted: (() => void) | undefined;
  let scope: ReturnType<typeof effectScope>;

  beforeEach(async () => {
    cookie.value = null;
    vi.stubGlobal("defineNuxtPlugin", <T>(plugin: T) => plugin);
    vi.stubGlobal("useCookie", () => cookie);
    vi.stubGlobal("useRequestHeaders", () => ({}));
    vi.stubGlobal("innerWidth", 1440);
    const plugin = (await import("../../app/plugins/viewport")).default;
    const hook = (name: string, callback: () => void) => {
      if (name === "app:mounted") appMounted = callback;
    };
    scope = effectScope();
    scope.run(() => plugin({ hook } as never));
  });

  afterEach(() => scope.stop());

  function resizeWindow(width: number) {
    vi.stubGlobal("innerWidth", width);
    window.dispatchEvent(new Event("resize"));
  }

  it("onthoudt niets voordat de app gemount is", () => {
    expect(cookie.value).toBeNull();
  });

  it("onthoudt de breedte zodra de app gemount is", () => {
    appMounted!();

    expect(cookie.value).toBe(1440);
  });

  it("onthoudt de nieuwe breedte na het vergroten of verkleinen", () => {
    resizeWindow(480);

    expect(cookie.value).toBe(480);
  });

  it("luistert niet meer nadat de plugin is opgeruimd", () => {
    scope.stop();

    resizeWindow(900);

    expect(cookie.value).toBeNull();
  });
});
