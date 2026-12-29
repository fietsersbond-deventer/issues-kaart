// @vitest-environment jsdom
//
// Het raamwerk van de app: navigatiebalk, app.vue met meldingen, de kaart-
// indelingen voor desktop en mobiel, de kaart-, onderwerp-, beheer- en
// instappagina's, en de plugins voor viewportbreedte en Matomo.
//
// Echt: de componenten, pagina's en plugins, en useFilterQuery, useListQuery,
// useIssueEditAvailability en useSnackbar waar een test die aanzet. Nep:
// Vuetify (eenvoudige stubs), de kaart en panelen (alleen hun slots of een
// lege stub) en de Nuxt-composables. De nepwaarden staan onder "Toestand":
// standaard is de gebruiker ingelogd beheerder op een desktop van 1280 px,
// met verbinding en zonder dat een ander het onderwerp bewerkt.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import {
  defineComponent,
  ref,
  reactive,
  effectScope,
  h,
  Suspense,
  type Ref,
} from "vue";
import { vueGlobals } from "./helpers/vue";
import { Slot, uiStubs } from "./helpers/ui";
import NavBar from "../app/components/NavBar.vue";
import { useFilterQuery } from "../app/composables/useFilterQuery";
import { useListQuery } from "../app/composables/useListQuery";
import Desktop from "../app/components/layout/LayoutDesktop.vue";
import Mobile from "../app/components/layout/LayoutMobile.vue";
import MapPage from "../app/pages/kaart.vue";
import IssuePage from "../app/pages/kaart/[id].vue";
import NewIssuePage from "../app/pages/kaart/new.vue";
import { useIssueEditAvailability } from "../app/composables/useIssueEditAvailability";
import AdminPage from "../app/pages/admin.vue";
import LoginPage from "../app/pages/login.vue";
import WelcomePage from "../app/pages/kaart/index.vue";
import type { Issue } from "../shared/types/Issue";
import { isExistingIssue } from "../shared/types/Issue";
import type { ModuleRuntimeHooks } from "vuetify-nuxt-module";

// ---------------------------------------------------------------------------
// Nep-onderdelen
// ---------------------------------------------------------------------------

/** De kaart: rendert alleen de slots voor bedieningselementen, 800 px breed. */
const MapSlot = defineComponent({
  template:
    '<div><slot name="bottom-left-controls" :map-width="800" /><slot name="top-left-controls" /></div>',
});
/** VNavigationDrawer: een <aside> met de breedte als attribuut. */
const Drawer = defineComponent({
  props: ["width"],
  template: '<aside :data-width="width"><slot /></aside>',
});
const stubs = {
  ...uiStubs,
  VLayout: Slot,
  VMain: Slot,
  VApp: Slot,
  VAppBar: Slot,
  VList: Slot,
  VListItem: defineComponent({
    props: ["title", "to"],
    template: '<a :href="to">{{ title }}</a>',
  }),
  VNavigationDrawer: Drawer,
  VToolbar: Slot,
  VTooltip: Slot,
  VIcon: true,
  MapToolbar: Slot,
  OnlineUsers: true,
  LoginForm: true,
  NuxtPage: Slot,
  NuxtLayout: Slot,
  NuxtLoadingIndicator: true,
  NuxtErrorBoundary: Slot,
  NavBar: true,
  VSnackbar: Slot,
  VExpansionPanels: Slot,
  VExpansionPanel: Slot,
  VExpansionPanelText: Slot,
  Map: MapSlot,
  MapLegend: true,
  MapLayerSwitcher: true,
  MapSidePanel: true,
  ClientOnly: Slot,
  LayoutMobile: true,
  LayoutDesktop: true,
  Intro: true,
  IssueEditForm: true,
  IssueDetails: true,
};

// ---------------------------------------------------------------------------
// Toestand
// ---------------------------------------------------------------------------

const DESKTOP_WIDTH = 1280;
const ORGANIZATION = "Organization";
const WEBSITE_URL = "https://example.test";
/** De teksttabel; zonder issue.singular geldt het standaardwoord "onderwerp". */
let texts: Record<string, string> = {};

const loggedIn = ref(true);
const mobile = ref(false);
const displayWidth = ref(DESKTOP_WIDTH);
const editing = ref(false);
const connected = ref(true);
/** Naam van wie het onderwerp bewerkt, of false. */
const lockedBy = ref<string | false>(false);
const mapMenuOpen = ref(false);
const signOut = vi.fn();
const useSeoMeta = vi.fn();
const startNewIssue = vi.fn();
const refreshIssue = vi.fn();
const isOutdated = ref(false);
const refreshFailed = ref(false);

let wrapper: VueWrapper;
enableAutoUnmount(afterEach);

beforeEach(() => {
  vueGlobals();
  signOut.mockReset();
  mapMenuOpen.value = false;
  loggedIn.value = true;
  mobile.value = false;
  displayWidth.value = DESKTOP_WIDTH;
  editing.value = false;
  connected.value = true;
  lockedBy.value = false;
  vi.stubGlobal("useUserSession", () => ({ loggedIn, clear: signOut }));
  vi.stubGlobal("useTexts", vi.fn());
  texts = {
    "navbar.header": ORGANIZATION,
    "navbar.websiteUrl": WEBSITE_URL,
    "navbar.contactUrl": WEBSITE_URL,
  };
  vi.stubGlobal("useCachedTexts", () => ({
    getText: (key: string) => (key in texts ? { text: texts[key] } : undefined),
  }));
  vi.stubGlobal("useVDisplay", () => ({ mobile, width: displayWidth }));
  vi.stubGlobal("onServerPrefetch", vi.fn());
  vi.stubGlobal("useTitle", vi.fn());
  vi.stubGlobal("useHead", vi.fn());
  useSeoMeta.mockReset();
  vi.stubGlobal("useSeoMeta", useSeoMeta);
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { organization: { name: ORGANIZATION } },
  }));
  vi.stubGlobal("useRequestURL", () => new URL("https://example.test/kaart"));
  vi.stubGlobal("useIssueOpenGraph", vi.fn());
  vi.stubGlobal("definePageMeta", vi.fn());
  vi.stubGlobal("navigateTo", vi.fn());
  vi.stubGlobal("useMapEventBus", () => ({ provide: vi.fn() }));
  vi.stubGlobal("useMapLayerPreference", () => ({
    preferredLayer: ref("Licht"),
  }));
  vi.stubGlobal("useMapMenu", () => ({ open: mapMenuOpen }));
  vi.stubGlobal("useIsEditing", () => ({
    isEditing: editing,
    setEditing: (value: boolean) => {
      editing.value = value;
    },
    toggleEditing: () => {
      editing.value = !editing.value;
    },
  }));
  vi.stubGlobal("useConnectionStatus", () => ({ isConnected: connected }));
  vi.stubGlobal("useIssueEditAvailability", useIssueEditAvailability);
  vi.stubGlobal("useIssueLocks", () => ({
    getEditAvailability: () => ({
      isConnected: connected.value,
      isLockedByOther: lockedBy.value,
      canEdit: connected.value && !lockedBy.value,
    }),
  }));
  vi.stubGlobal("storeToRefs", (x: unknown) => x);
  startNewIssue.mockReset();
  refreshIssue.mockReset();
  isOutdated.value = false;
  refreshFailed.value = false;
  vi.stubGlobal("useSelectedIssue", () => ({
    startNewIssue,
    refreshIssue,
    isOutdated,
    refreshFailed,
    issue: ref({
      id: 1,
      title: "Issue",
      tags: [],
      geometry: { type: "Point", coordinates: [6, 52] },
    } as unknown as Issue),
  }));
  vi.stubGlobal("useRoute", () => ({ params: { id: "1" } }));
  vi.stubGlobal("useIssueNotifications", vi.fn());
  vi.stubGlobal(
    "useIssues",
    vi.fn(() => ({ load: vi.fn() })),
  );
  vi.stubGlobal("callOnce", (_key: string, callback: () => unknown) =>
    callback(),
  );
  vi.stubGlobal("isExistingIssue", isExistingIssue);
  vi.stubGlobal("useRoles", () => ({ isAdmin: ref(true) }));
  vi.stubGlobal("useAdminSections", () => ({
    available: ref(["legends", "tags", "texts", "import"]),
    hasAdminAccess: ref(true),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

async function logOut() {
  loggedIn.value = false;
  await flushPromises();
}

/** De knoppen en de online gebruikers in de navigatiebalk, op volgorde. */
function navBarOrder() {
  return wrapper
    .findAll("button, online-users-stub")
    .map((element) => element.attributes("aria-label") ?? "online gebruikers");
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("navigatiebalk op desktop", () => {
  beforeEach(() => {
    vi.stubGlobal("useRoute", () => ({
      query: { cat: "1,2", tag: "bike", s: "crossing", page: "2" },
    }));
    vi.stubGlobal("useFilterQuery", useFilterQuery);
    vi.stubGlobal("useListQuery", useListQuery);
    // De laatste lijstweergave had dezelfde filters als de huidige URL.
    useListQuery().rememberListQuery({
      s: "old",
      page: "4",
      pageSize: "25",
      cat: "1,2",
      tag: "bike",
    });
    wrapper = mount(NavBar, {
      global: { stubs, directives: { tooltip: () => {} } },
    });
  });

  /** De `to` van de knoppen met een route-object: kaart en lijst. */
  function routeLinks() {
    return wrapper
      .findAllComponents({ name: "VBtn" })
      .map((button) => button.vm.$attrs.to)
      .filter((to) => typeof to === "object");
  }

  it("toont de koptekst van de afdeling", () => {
    expect(wrapper.text()).toContain(ORGANIZATION);
  });

  it("noemt de knop voor iets nieuws met het woord van de afdeling", () => {
    texts["issue.singular"] = "knelpunt";
    wrapper = mount(NavBar, {
      global: { stubs, directives: { tooltip: () => {} } },
    });

    expect(exists('button[aria-label="Nieuw knelpunt toevoegen"]')).toBe(true);
  });

  it("houdt in de kaartlink de categorie- en tagfilters vast", () => {
    expect(routeLinks()[0]).toEqual({
      path: "/kaart",
      query: { cat: "1,2", tag: "bike" },
    });
  });

  it("brengt met de lijstlink de laatste zoekopdracht, pagina en paginagrootte terug", () => {
    expect(routeLinks()[1]).toEqual({
      path: "/lijst",
      query: { s: "old", page: "4", pageSize: "25", cat: "1,2", tag: "bike" },
    });
  });

  it("toont de online gebruikers direct links van uitloggen", () => {
    expect(navBarOrder()).toEqual([
      "Ga naar kaart",
      "Ga naar lijst",
      "Nieuw onderwerp toevoegen",
      "Beheer",
      "online gebruikers",
      "Uitloggen",
    ]);
  });

  it("logt uit en blijft op de huidige pagina", async () => {
    await wrapper.get('button[aria-label="Uitloggen"]').trigger("click");
    await flushPromises();

    expect(signOut).toHaveBeenCalled();
    expect(globalThis.navigateTo).not.toHaveBeenCalled();
  });

  it.each([
    [
      "een beheerpagina",
      [{ meta: { middleware: ["auth", "admin"] } }, { meta: {} }],
    ],
    ["de afdrukpagina", [{ meta: { middleware: "auth" } }]],
  ])(
    "toont na uitloggen op %s het loginscherm met de pagina als redirect",
    async (_label, matched) => {
      vi.stubGlobal("useRoute", () => ({
        query: {},
        fullPath: "/admin/users?page=2",
        matched,
      }));
      wrapper = mount(NavBar, {
        global: { stubs, directives: { tooltip: () => {} } },
      });

      await wrapper.get('button[aria-label="Uitloggen"]').trigger("click");
      await flushPromises();

      expect(signOut).toHaveBeenCalled();
      expect(globalThis.navigateTo).toHaveBeenCalledWith({
        path: "/login",
        query: { redirect: "/admin/users?page=2" },
      });
    },
  );

  it("gaat na uitloggen naar de pagina die de beveiligde pagina opgeeft", async () => {
    vi.stubGlobal("useRoute", () => ({
      query: {},
      fullPath: "/kaart/new",
      meta: { navigateUnauthenticatedTo: "/kaart" },
      matched: [{ meta: {} }, { meta: { middleware: "auth" } }],
    }));
    wrapper = mount(NavBar, {
      global: { stubs, directives: { tooltip: () => {} } },
    });

    await wrapper.get('button[aria-label="Uitloggen"]').trigger("click");
    await flushPromises();

    expect(globalThis.navigateTo).toHaveBeenCalledWith("/kaart");
  });

  it("toont bezoekers een link naar de website van de afdeling", async () => {
    await logOut();

    expect(
      wrapper.get('button[aria-label="Afdeling"]').attributes("href"),
    ).toBe(WEBSITE_URL);
  });

  it("toont geen link naar beheer zonder beheeronderdelen", () => {
    vi.stubGlobal("useAdminSections", () => ({ hasAdminAccess: ref(false) }));
    wrapper = mount(NavBar, {
      global: { stubs, directives: { tooltip: () => {} } },
    });

    expect(exists('button[aria-label="Beheer"]')).toBe(false);
    expect(exists('button[aria-label="Uitloggen"]')).toBe(true);
  });

  it("toont bezoekers geen link naar beheer", async () => {
    await logOut();

    expect(exists('button[aria-label="Beheer"]')).toBe(false);
  });
});

describe("navigatiebalk op mobiel", () => {
  const VMenu = defineComponent({
    template: '<div><slot name="activator" :props="{}" /><slot /></div>',
  });

  beforeEach(() => {
    mobile.value = true;
    vi.stubGlobal("useFilterQuery", () => ({}));
    vi.stubGlobal("useListQuery", () => ({ listQuery: {} }));
    wrapper = mount(NavBar, {
      global: {
        stubs: { ...stubs, VMenu },
        directives: { tooltip: () => {} },
      },
    });
  });

  /** De teksten van de items in het menu "Meer" (het logo is ook een link). */
  function menuItems() {
    return wrapper.findAll("a:not(.logo)");
  }

  it("toont alleen kaart, lijst, nieuw onderwerp en het menu als knop", () => {
    const buttonLabels = wrapper
      .findAll("button")
      .map((button) => button.attributes("aria-label"));

    expect(buttonLabels).toEqual([
      "Ga naar kaart",
      "Ga naar lijst",
      "Nieuw onderwerp toevoegen",
      "Meer",
    ]);
  });

  it("toont de online gebruikers direct links van het menu", () => {
    expect(navBarOrder()).toEqual([
      "Ga naar kaart",
      "Ga naar lijst",
      "Nieuw onderwerp toevoegen",
      "online gebruikers",
      "Meer",
    ]);
  });

  it("toont maar één avatar van de online gebruikers", () => {
    expect(
      wrapper.findComponent({ name: "OnlineUsers" }).attributes("max-avatars"),
    ).toBe("1");
  });

  it("zet beheer en uitloggen in het menu", () => {
    expect(menuItems().map((item) => item.text())).toEqual([
      "Beheer",
      "Uitloggen",
    ]);
  });

  it("logt uit via het menu", async () => {
    await menuItems()[1]!.trigger("click");
    await flushPromises();

    expect(signOut).toHaveBeenCalled();
  });

  it("zet voor bezoekers afdeling, contact en inloggen in het menu", async () => {
    await logOut();

    expect(menuItems().map((item) => item.text())).toEqual([
      "Afdeling",
      "Contact",
      "Inloggen beheer",
    ]);
  });
});

describe("meldingen in de app", () => {
  /** VAlert en VSnackbar onderscheidbaar, zodat de test ziet welke wordt gebruikt. */
  const appStubs = {
    ...stubs,
    VAlert: { template: '<div class="alert"><slot /></div>' },
    VSnackbar: { template: '<div class="snackbar"><slot /></div>' },
  };

  async function mountApp() {
    const App = (await import("../app/app.vue")).default;
    wrapper = mount(App, { global: { stubs: appStubs } });
  }

  async function snackbar() {
    const { useSnackbar } = await import("../app/composables/useSnackbar");
    return useSnackbar();
  }

  it("toont een blijvende melding als waarschuwing", async () => {
    (await snackbar()).showPersistent("Offline", "warning");

    await mountApp();

    expect(wrapper.get(".alert").text()).toBe("Offline");
  });

  it("toont een tijdelijke melding als snackbar", async () => {
    await mountApp();

    (await snackbar()).showMessage("Saved");
    await flushPromises();

    expect(wrapper.get(".snackbar").text()).toBe("Saved");
  });

  it("start de meldingen over gewijzigde onderwerpen", async () => {
    await mountApp();

    expect(globalThis.useIssueNotifications).toHaveBeenCalledTimes(1);
  });
});

describe("kaartindeling op desktop", () => {
  // De zijbalk is de helft van het scherm, maar hoogstens 600 px.
  it.each([
    { screenWidth: 1280, drawerWidth: 600 },
    { screenWidth: 800, drawerWidth: 400 },
  ])(
    "maakt de zijbalk $drawerWidth px breed bij een scherm van $screenWidth px",
    async ({ screenWidth, drawerWidth }) => {
      displayWidth.value = screenWidth;

      wrapper = mount(Desktop, { global: { stubs } });
      await flushPromises();

      expect(wrapper.getComponent(Drawer).props("width")).toBe(drawerWidth);
    },
  );
});

describe("kaartindeling op mobiel", () => {
  const sheetHeight = ref(50);
  const isDragging = ref(false);
  const setHeight = vi.fn((height: number) => {
    sheetHeight.value = height;
  });

  beforeEach(() => {
    sheetHeight.value = 50;
    isDragging.value = false;
    setHeight.mockClear();
    vi.stubGlobal("useBottomSheet", () => ({
      sheetHeight,
      setHeight,
      sheetContentRef: ref(null),
      isDragging,
      startDrag: vi.fn(),
      onDrag: vi.fn(),
      endDrag: vi.fn(),
    }));
    wrapper = mount(Mobile, { global: { stubs } });
  });

  async function pressOnHandle(key: string) {
    await wrapper.get(".drag-handle").trigger("keydown", { key });
  }

  it("maakt het onderpaneel zo hoog als de bottom sheet aangeeft, plus de greep", () => {
    expect(wrapper.get(".bottom-sheet").attributes("style")).toContain(
      "height: calc(50% + 8px)",
    );
  });

  it("klapt het onderpaneel uit tot 75% met Enter", async () => {
    await pressOnHandle("Enter");

    expect(sheetHeight.value).toBe(75);
  });

  it("klapt een uitgeklapt onderpaneel in tot 40% met de spatiebalk", async () => {
    sheetHeight.value = 75;

    await pressOnHandle(" ");

    expect(sheetHeight.value).toBe(40);
  });

  it("klapt het onderpaneel uit met een tik op de greep", async () => {
    await wrapper.get(".drag-handle").trigger("click");

    expect(sheetHeight.value).toBe(75);
  });

  it("negeert de klik die na het slepen volgt", async () => {
    isDragging.value = true;

    await wrapper.get(".drag-handle").trigger("click");

    expect(sheetHeight.value).toBe(50);
  });

  it("opent het menu met kaartlagen en legenda", async () => {
    await wrapper
      .get('button[aria-label="Kaartlagen en legenda openen"]')
      .trigger("click");

    expect(mapMenuOpen.value).toBe(true);
  });
});

describe("kaartpagina", () => {
  beforeEach(async () => {
    // kaart.vue heeft een async setup en moet daarom in Suspense staan.
    const Page = defineComponent({
      setup: () => () => h(Suspense, null, { default: () => h(MapPage) }),
    });
    wrapper = mount(Page, { global: { stubs } });
    await flushPromises();
  });

  it("laadt de onderwerpen", () => {
    expect(globalThis.useIssues).toHaveBeenCalledTimes(1);
  });

  it("toont op desktop de desktopindeling", () => {
    expect(exists("layout-desktop-stub")).toBe(true);
  });

  it("wisselt naar de mobiele indeling als het scherm mobiel wordt", async () => {
    mobile.value = true;
    await flushPromises();

    expect(exists("layout-mobile-stub")).toBe(true);
  });
});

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
    const plugin = (await import("../app/plugins/viewport")).default;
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
    const plugin = (await import("../app/plugins/viewport")).default;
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

describe("onderwerppagina", () => {
  const OTHER_EDITOR = "Andere gebruiker";
  const EDIT = 'button[aria-label="Bewerken"]';
  const CANCEL_EDIT = 'button[aria-label="Bewerken annuleren"]';
  const LOCKED = `button[aria-label="Bewerkt door ${OTHER_EDITOR}"]`;
  const DISCONNECTED_MESSAGE =
    "Verbinding verbroken - bewerken is niet mogelijk";

  beforeEach(() => {
    wrapper = mount(IssuePage, {
      global: {
        stubs,
        mocks: { isExistingIssue, $vuetify: { display: { mobile: false } } },
      },
    });
  });

  async function setState(state: {
    connected?: boolean;
    lockedBy?: string | false;
  }) {
    if (state.connected !== undefined) connected.value = state.connected;
    if (state.lockedBy !== undefined) lockedBy.value = state.lockedBy;
    await flushPromises();
  }

  it("toont de details van het onderwerp", () => {
    expect(exists("issue-details-stub")).toBe(true);
  });

  it("zet de bewerkmodus aan met Bewerken", async () => {
    await wrapper.get(EDIT).trigger("click");

    expect(editing.value).toBe(true);
  });

  it("kan bewerken ook zonder verbinding annuleren", async () => {
    await wrapper.get(EDIT).trigger("click");
    await setState({ connected: false });

    await wrapper.get(CANCEL_EDIT).trigger("click");

    expect(editing.value).toBe(false);
  });

  describe("als een ander het onderwerp bewerkt", () => {
    beforeEach(() => setState({ lockedBy: OTHER_EDITOR }));

    it("biedt Bewerken niet aan", () => {
      expect(exists(EDIT)).toBe(false);
    });

    it("toont wie het onderwerp bewerkt", () => {
      expect(exists(LOCKED)).toBe(true);
    });

    it("biedt Bewerken weer aan zodra de ander klaar is", async () => {
      await setState({ lockedBy: false });

      await wrapper.get(EDIT).trigger("click");

      expect(editing.value).toBe(true);
    });
  });

  describe("als er een nieuwere versie van het onderwerp is", () => {
    beforeEach(async () => {
      isOutdated.value = true;
      await flushPromises();
    });

    it("schakelt Bewerken uit tot die versie binnen is", async () => {
      expect(wrapper.get(EDIT).attributes("disabled")).toBeDefined();

      isOutdated.value = false;
      await flushPromises();

      expect(wrapper.get(EDIT).attributes("disabled")).toBeUndefined();
    });

    it("biedt een nieuwe poging aan als het ophalen mislukt", async () => {
      refreshFailed.value = true;
      await flushPromises();
      expect(wrapper.text()).toContain(
        "De nieuwste versie kon niet worden geladen",
      );

      await wrapper
        .findAll("button")
        .find((button) => button.text() === "Opnieuw proberen")!
        .trigger("click");

      expect(refreshIssue).toHaveBeenCalledOnce();
    });
  });

  describe("zonder verbinding", () => {
    beforeEach(() => setState({ connected: false, lockedBy: OTHER_EDITOR }));

    it("meldt dat bewerken niet mogelijk is", () => {
      expect(wrapper.text()).toContain(DISCONNECTED_MESSAGE);
    });

    it("biedt Bewerken niet aan", () => {
      expect(exists(EDIT)).toBe(false);
    });

    it("toont niet wie het onderwerp bewerkt", () => {
      expect(exists(LOCKED)).toBe(false);
    });

    it("toont weer wie het onderwerp bewerkt als de verbinding terug is", async () => {
      await setState({ connected: true });

      expect(exists(LOCKED)).toBe(true);
    });
  });

  it("stopt de bewerkmodus bij het verlaten van de pagina", async () => {
    await wrapper.get(EDIT).trigger("click");

    wrapper.unmount();

    expect(editing.value).toBe(false);
  });
});

describe("pagina voor een nieuw onderwerp", () => {
  const CANCEL = 'button[aria-label="Annuleren"]';

  beforeEach(() => {
    wrapper = mount(NewIssuePage, {
      global: {
        stubs: { ...stubs, IssueEditForm: true, IssueEditDialog: true },
        mocks: { $vuetify: { display: { mobile: false } } },
      },
    });
  });

  it("is alleen voor ingelogde gebruikers en stuurt anderen naar de kaart", () => {
    expect(globalThis.definePageMeta).toHaveBeenCalledWith({
      middleware: "auth",
      navigateUnauthenticatedTo: "/kaart",
    });
  });

  it("begint bij het openen met een leeg concept", () => {
    expect(startNewIssue).toHaveBeenCalledOnce();
  });

  it("toont direct het formulier voor een nieuw onderwerp", () => {
    expect(wrapper.get("issue-edit-form-stub").attributes("is-new")).toBe(
      "true",
    );
  });

  it("gaat bij annuleren terug naar de kaart", async () => {
    await wrapper.get(CANCEL).trigger("click");

    expect(globalThis.navigateTo).toHaveBeenCalledWith("/kaart");
  });

  it.each(["IssueEditForm", "IssueEditDialog"])(
    "gaat terug naar de kaart als %s wordt geannuleerd",
    async (name) => {
      wrapper.getComponent({ name }).vm.$emit("cancel");
      await flushPromises();

      expect(globalThis.navigateTo).toHaveBeenCalledWith("/kaart");
    },
  );
});

describe("beheerpagina", () => {
  function mountAdmin() {
    wrapper = mount(AdminPage, { global: { stubs } });
  }

  function hasLink(path: string) {
    return exists(`a[href="${path}"]`);
  }

  /** Of het menu is ingeklapt tot een rij iconen. */
  function isRail() {
    return wrapper.get("aside").attributes("rail") === "true";
  }

  /** Een gewone gebruiker die deze onderdelen mag gebruiken. */
  function mountForUser(available: string[]) {
    vi.stubGlobal("useRoles", () => ({
      isAdmin: ref(false),
      isSuperadmin: ref(false),
    }));
    vi.stubGlobal("useAdminSections", () => ({ available: ref(available) }));
    mountAdmin();
  }

  it.each([
    { path: "/admin/legends", title: "Categorieën" },
    { path: "/admin/tags", title: "Tags" },
    { path: "/admin/texts", title: "Teksten" },
    { path: "/admin/import", title: "Importeren" },
  ])(
    "toont de link naar $title als je dat mag gebruiken",
    ({ path, title }) => {
      mountForUser(["legends", "tags", "texts", "import"]);

      expect(wrapper.get(`a[href="${path}"]`).text()).toBe(title);
    },
  );

  it("toont geen link naar een onderdeel dat je niet mag gebruiken", () => {
    mountForUser(["legends"]);

    expect(hasLink("/admin/tags")).toBe(false);
  });

  it("toont een gewone gebruiker geen gebruikersbeheer", () => {
    mountForUser(["legends"]);

    expect(hasLink("/admin/users")).toBe(false);
  });

  it("toont een beheerder het gebruikersbeheer, maar niet de toegang", () => {
    vi.stubGlobal("useRoles", () => ({
      isAdmin: ref(true),
      isSuperadmin: ref(false),
    }));
    mountAdmin();

    expect(wrapper.get('a[href="/admin/users"]').text()).toBe("Gebruikers");
    expect(hasLink("/admin/access")).toBe(false);
  });

  it("toont een superadmin de toegang", () => {
    vi.stubGlobal("useRoles", () => ({
      isAdmin: ref(true),
      isSuperadmin: ref(true),
    }));
    mountAdmin();

    expect(wrapper.get('a[href="/admin/access"]').text()).toBe("Toegang");
  });

  describe("op desktop", () => {
    beforeEach(mountAdmin);

    it("toont het volledige menu", () => {
      expect(isRail()).toBe(false);
    });

    it("biedt geen knop om het menu uit te klappen", () => {
      expect(exists('[aria-label="Menu uitklappen"]')).toBe(false);
    });
  });

  describe("op mobiel", () => {
    beforeEach(() => {
      mobile.value = true;
      mountAdmin();
    });

    it("klapt het menu in tot een rij iconen", () => {
      expect(isRail()).toBe(true);
    });

    it("klapt het menu uit met de menuknop", async () => {
      await wrapper.get('[aria-label="Menu uitklappen"]').trigger("click");

      expect(isRail()).toBe(false);
    });

    it("klapt het menu weer in na het kiezen van een onderdeel", async () => {
      await wrapper.get('[aria-label="Menu uitklappen"]').trigger("click");

      await wrapper.get('a[href="/admin/tags"]').trigger("click");

      expect(isRail()).toBe(true);
    });
  });
});

describe("instappagina's", () => {
  it("toont op de inlogpagina het inlogformulier", () => {
    wrapper = mount(LoginPage, { global: { stubs } });

    expect(exists("login-form-stub")).toBe(true);
  });

  it("toont op de welkomstpagina de introductie", () => {
    wrapper = mount(WelcomePage, { global: { stubs } });

    expect(exists("intro-stub")).toBe(true);
  });

  it("geeft de welkomstpagina een beschrijving met de naam van de afdeling", () => {
    wrapper = mount(WelcomePage, { global: { stubs } });

    const { description } = useSeoMeta.mock.calls.at(-1)![0];
    expect(description()).toBe(
      `Alle onderwerpen van ${ORGANIZATION} op de kaart.`,
    );
  });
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
    const plugin = (await import("../app/plugins/matomo.client")).default;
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
      await import("../app/composables/useMatomoTracking");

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

describe("toegang tot beheeronderdelen", () => {
  async function middleware(name: "admin-section" | "admin-sections.global") {
    vi.stubGlobal("defineNuxtRouteMiddleware", (handler: unknown) => handler);
    const { default: handler } = await import(`../app/middleware/${name}.ts`);
    return handler as (to: object) => unknown;
  }

  /** Een gewone gebruiker die deze onderdelen mag gebruiken. */
  async function runForUser(path: string, available: string[]) {
    vi.stubGlobal("useRoles", () => ({ isAdmin: ref(false) }));
    vi.stubGlobal("useAdminSections", () => ({ available: ref(available) }));
    return (await middleware("admin-section"))({ path });
  }

  it.each([
    { path: "/admin", open: ["tags", "texts"], to: "/admin/tags" },
    { path: "/admin/legends", open: ["tags"], to: "/admin/tags" },
    { path: "/admin/users", open: ["texts"], to: "/admin/texts" },
    { path: "/admin/tags", open: [], to: "/" },
  ])(
    "stuurt een gewone gebruiker van $path naar $to",
    async ({ path, open, to }) => {
      expect(await runForUser(path, open)).toBe(to);
    },
  );

  it("laat een gewone gebruiker een open onderdeel gebruiken", async () => {
    expect(await runForUser("/admin/tags", ["tags"])).toBeUndefined();
  });

  it("stuurt een admin van /admin naar categorieën en laat hem verder door", async () => {
    const run = await middleware("admin-section");

    expect(await run({ path: "/admin" })).toBe("/admin/legends");
    expect(await run({ path: "/admin/import" })).toBeUndefined();
  });

  it("haalt bij navigeren de beheeronderdelen op", async () => {
    const load = vi.fn();
    vi.stubGlobal("useAdminSections", () => ({ load }));

    await (
      await middleware("admin-sections.global")
    )({ path: "/kaart" });

    expect(load).toHaveBeenCalledOnce();
  });
});

describe("paginabeveiliging", () => {
  async function runAuthMiddleware(meta: Record<string, unknown> = {}) {
    vi.stubGlobal("defineNuxtRouteMiddleware", (handler: unknown) => handler);
    const { default: middleware } = await import("../app/middleware/auth");
    const run = middleware as unknown as (to: object) => unknown;
    return run({ fullPath: "/admin/users?page=2", meta });
  }

  it("laat een ingelogde gebruiker door", async () => {
    loggedIn.value = true;
    expect(await runAuthMiddleware()).toBeUndefined();
    expect(globalThis.navigateTo).not.toHaveBeenCalled();
  });

  it("stuurt een bezoeker naar het inlogscherm, dat daarna terugkeert", async () => {
    loggedIn.value = false;
    await runAuthMiddleware();
    expect(globalThis.navigateTo).toHaveBeenCalledWith({
      path: "/login",
      query: { redirect: "/admin/users?page=2" },
    });
  });

  it("stuurt een bezoeker naar de pagina die de pagina opgeeft", async () => {
    loggedIn.value = false;
    await runAuthMiddleware({ navigateUnauthenticatedTo: "/kaart" });
    expect(globalThis.navigateTo).toHaveBeenCalledWith("/kaart");
  });
});
