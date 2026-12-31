// Gedeelde opzet voor het raamwerk van de app en de pagina's daarin.
//
// Nep: Vuetify (eenvoudige stubs), de kaart en panelen (alleen hun slots of een
// lege stub) en de Nuxt-composables. Standaard is de gebruiker ingelogd beheerder
// op een desktop van 1280 px, met verbinding en zonder dat een ander het
// onderwerp bewerkt.
import { afterEach, beforeEach, vi } from "vitest";
import { enableAutoUnmount, flushPromises } from "@vue/test-utils";
import { defineComponent, ref } from "vue";
import { vueGlobals } from "./vue";
import { Slot, uiStubs } from "./ui";
import { useIssueEditAvailability } from "../../app/composables/useIssueEditAvailability";
import type { Issue } from "../../shared/types/Issue";
import { isExistingIssue } from "../../shared/types/Issue";

/** De kaart: rendert alleen de slots voor bedieningselementen, 800 px breed. */
const MapSlot = defineComponent({
  template:
    '<div><slot name="bottom-left-controls" :map-width="800" /><slot name="top-left-controls" /></div>',
});
/** VNavigationDrawer: een <aside> met de breedte als attribuut. */
export const Drawer = defineComponent({
  props: ["width"],
  template: '<aside :data-width="width"><slot /></aside>',
});
export const stubs = {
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

const DESKTOP_WIDTH = 1280;
export const ORGANIZATION = "Organization";
export const WEBSITE_URL = "https://example.test";
/** De teksttabel; zonder issue.singular geldt het standaardwoord "onderwerp". */
export const texts: Record<string, string> = {};

const loggedIn = ref(true);
export const mobile = ref(false);
export const displayWidth = ref(DESKTOP_WIDTH);
export const editing = ref(false);
export const connected = ref(true);
/** Naam van wie het onderwerp bewerkt, of false. */
export const lockedBy = ref<string | false>(false);
export const mapMenuOpen = ref(false);
export const signOut = vi.fn();
export const useSeoMeta = vi.fn();
export const startNewIssue = vi.fn();
export const refreshIssue = vi.fn();
export const isOutdated = ref(false);
export const refreshFailed = ref(false);

/** Zet voor elke test in dit bestand de Nuxt-functies en de toestand klaar. */
export function setupAppShell() {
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
    for (const key of Object.keys(texts)) Reflect.deleteProperty(texts, key);
    Object.assign(texts, {
      "navbar.header": ORGANIZATION,
      "navbar.websiteUrl": WEBSITE_URL,
      "navbar.contactUrl": WEBSITE_URL,
    });
    vi.stubGlobal("useCachedTexts", () => ({
      getText: (key: string) =>
        key in texts ? { text: texts[key] } : undefined,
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
    vi.stubGlobal("useUnavailableTagsWarning", vi.fn());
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
      available: ref(["categories", "tags", "texts", "import"]),
      hasAdminAccess: ref(true),
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
}

export async function logOut() {
  loggedIn.value = false;
  await flushPromises();
}
