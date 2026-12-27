// @vitest-environment jsdom
//
// Weergavecomponenten: iconen en chips (AppIcon, CategoryChip, Tag,
// LegendIndicator), online gebruikers (UserAvatar, OnlineUsers),
// MobileCollapsible, Intro, IssueDetails, ShareButton, ImageViewer,
// TextEditorDialog, IssueComments, CommentEditor, LinkDialog en StreetViewDialog.
//
// Echt: de componenten, getContrastColor, parseDbTimestamp, handleLocalLinks
// en useStreetViewEmbeds. Nep: Vuetify (eenvoudige stubs; VIcon toont zijn icoon
// als `data-icon`, een Iconify-icoon als `data-iconify`, een tooltip zet zijn
// tekst in `data-tooltip`), Quill, de snackbar (showError, showSuccess,
// showPersistent zijn mocks), de filters, de API's en de browser-API's voor
// delen en klembord. Standaard is de gebruiker ingelogd en het scherm geen
// mobiel.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { computed, defineComponent, ref } from "vue";
import { vueGlobals } from "./helpers/vue";
import { Field, Slot, uiStubs } from "./helpers/ui";
import AppIcon from "../app/components/AppIcon.vue";
import CategoryChip from "../app/components/CategoryChip.vue";
import Tag from "../app/components/Tag.vue";
import LegendIndicator from "../app/components/LegendIndicator.vue";
import UserAvatar from "../app/components/UserAvatar.vue";
import OnlineUsers from "../app/components/OnlineUsers.vue";
import MobileCollapsible from "../app/components/MobileCollapsible.vue";
import Intro from "../app/components/Intro.vue";
import IssueDetails from "../app/components/IssueDetails.vue";
import ShareButton from "../app/components/ShareButton.vue";
import ImageViewer from "../app/components/ImageViewer.vue";
import TextEditor from "../app/components/TextEditorDialog.client.vue";
import IssueComments from "../app/components/IssueComments.client.vue";
import CommentEditor from "../app/components/CommentEditor.client.vue";
import LinkDialog from "../app/components/LinkDialog.vue";
import StreetViewDialog from "../app/components/StreetViewDialog.vue";
import { getContrastColor } from "../app/utils/getContrastColor";
import { parseDbTimestamp } from "../app/utils/parseDbTimestamp";
import { handleLocalLinks } from "../app/utils/handleLocalLinks";
import { useStreetViewEmbeds } from "../app/composables/useStreetViewEmbeds";
import type { Issue } from "../shared/types/Issue";
import type { Comment } from "../shared/types/Comment";

vi.mock("@vueup/vue-quill", () => ({
  QuillEditor: { name: "QuillEditor", template: "<div />" },
  loadQuill: vi.fn().mockResolvedValue({ register: vi.fn() }),
}));
vi.mock("quill-image-compress", () => ({
  imageCompressor: {},
}));

// ---------------------------------------------------------------------------
// Nep-onderdelen
// ---------------------------------------------------------------------------

const Tooltip = defineComponent({
  props: ["text"],
  template:
    '<span :data-tooltip="text"><slot name="activator" :props="{}" /><slot /></span>',
});
const VIconStub = defineComponent({
  props: ["icon", "color", "size"],
  template: '<i :data-icon="icon"><slot /></i>',
});
const IconifyStub = defineComponent({
  props: ["name", "color", "size", "mode"],
  template: '<i :data-iconify="name" :data-mode="mode" />',
});
const stubs = {
  ...uiStubs,
  VChip: Slot,
  VTooltip: Tooltip,
  VIcon: VIconStub,
  Icon: IconifyStub,
  AppIcon,
  VAvatar: Slot,
};

// ---------------------------------------------------------------------------
// Testdata en toestand
// ---------------------------------------------------------------------------

const legend = {
  id: 1,
  name: "Routes",
  description: "Safe routes",
  color: "#123456",
  created_at: "2026-01-01",
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const showError = vi.fn();
const showSuccess = vi.fn();
const showPersistent = vi.fn();
const browserNavigator = window.navigator;
const mobile = ref(false);
const loggedIn = ref(true);

let wrapper: VueWrapper;
enableAutoUnmount(afterEach);

beforeEach(() => {
  showError.mockClear();
  showSuccess.mockClear();
  showPersistent.mockClear();
  vueGlobals();
  loggedIn.value = true;
  mobile.value = false;
  vi.stubGlobal("useVDisplay", () => ({ mobile }));
  vi.stubGlobal("getContrastColor", getContrastColor);
  vi.stubGlobal("parseDbTimestamp", parseDbTimestamp);
  vi.stubGlobal("handleLocalLinks", handleLocalLinks);
  vi.stubGlobal("useIssues", () => ({ issues: [] }));
  vi.stubGlobal("useUserSession", () => ({ loggedIn }));
  vi.stubGlobal("storeToRefs", (value: unknown) => value);
  vi.stubGlobal("useCategoryFilters", () => ({
    isShowingAllCategories: ref(true),
    isCategoryVisible: () => true,
    toggleCategoryVisibility: vi.fn(),
  }));
  vi.stubGlobal("useTagFilters", () => ({
    hasTag: () => false,
    toggleTag: vi.fn(),
  }));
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

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

function button(text: string) {
  return wrapper.findAll("button").find((b) => b.text().trim() === text)!;
}

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("AppIcon", () => {
  it("toont een naam als mdi-bike als lettertype-icoon", () => {
    wrapper = mount(AppIcon, {
      props: { icon: "mdi-bike" },
      global: { stubs },
    });

    expect(exists('i[data-icon="mdi-bike"]')).toBe(true);
  });

  it("toont een naam met voorvoegsel als Iconify-icoon", () => {
    wrapper = mount(AppIcon, {
      props: { icon: "tabler:bike", color: "red" },
      global: { stubs },
    });

    expect(exists('i[data-iconify="tabler:bike"]')).toBe(true);
  });

  it("tekent met svg elk icoon als SVG, ook een naam als mdi-bike", () => {
    wrapper = mount(AppIcon, {
      props: { icon: "mdi-bike", svg: true },
      global: { stubs },
    });

    expect(exists('i[data-iconify="mdi:bike"][data-mode="svg"]')).toBe(true);
    expect(exists("i[data-icon]")).toBe(false);
  });

  it("tekent met svg een Iconify-icoon als SVG", () => {
    wrapper = mount(AppIcon, {
      props: { icon: "tabler:bike", svg: true },
      global: { stubs },
    });

    expect(exists('i[data-iconify="tabler:bike"][data-mode="svg"]')).toBe(true);
  });
});

describe("categorie- en tagchips", () => {
  // De chips staan in een link, zoals in de lijst met onderwerpen. De filters
  // zijn nep: categorie 1 is zichtbaar, en een tag is gekozen als hij in
  // selectedTags staat.
  const showingAllCategories = ref(true);
  const selectedTags = ref<string[]>([]);
  const toggleCategoryVisibility = vi.fn();
  const toggleTag = vi.fn();
  const parentClick = vi.fn();
  const bikeTag = {
    tag: "bike",
    label: null,
    description: "Cycling",
    icon: null,
  };

  const ChipsInLink = defineComponent({
    components: { CategoryChip, Tag },
    props: ["legend", "tag", "filterable"],
    setup: () => ({ parentClick }),
    template:
      '<a @click="parentClick"><CategoryChip :legend="legend" /><Tag :tag="tag" :filterable="filterable" /></a>',
  });

  beforeEach(() => {
    showingAllCategories.value = true;
    selectedTags.value = [];
    toggleCategoryVisibility.mockClear();
    toggleTag.mockClear();
    parentClick.mockClear();
    vi.stubGlobal("useCategoryFilters", () => ({
      isShowingAllCategories: showingAllCategories,
      isCategoryVisible: (id: number) => id === 1,
      toggleCategoryVisibility,
    }));
    vi.stubGlobal("useTagFilters", () => ({
      hasTag: (tag: string) => selectedTags.value.includes(tag),
      toggleTag,
    }));
  });

  function mountChips(props: { tag?: object; filterable?: boolean } = {}) {
    wrapper = mount(ChipsInLink, {
      props: { legend, tag: bikeTag, ...props },
      global: { stubs, mocks: { getContrastColor } },
    });
  }

  function categoryChip() {
    return wrapper.findComponent(CategoryChip);
  }
  function tagChip() {
    return wrapper.findComponent(Tag);
  }

  /** Filtert op categorie 1 en tag "bike". */
  async function selectBoth() {
    showingAllCategories.value = false;
    selectedTags.value = ["bike"];
    await flushPromises();
  }

  describe("categoriechip", () => {
    it("toont de naam van de categorie", () => {
      mountChips();

      expect(categoryChip().text()).toContain("Routes");
    });

    it("toont de beschrijving als tooltip", () => {
      mountChips();

      expect(categoryChip().text()).toContain("Safe routes");
    });

    it("toont geen vinkje zolang alle categorieën zichtbaar zijn", () => {
      mountChips();

      expect(categoryChip().find('[data-icon="mdi-check"]').exists()).toBe(
        false,
      );
    });

    it("toont een vinkje als de categorie gekozen is", async () => {
      mountChips();
      await selectBoth();

      expect(categoryChip().find('[data-icon="mdi-check"]').exists()).toBe(
        true,
      );
    });

    it("meldt aan hulpsoftware dat de categorie gekozen is", async () => {
      mountChips();
      await selectBoth();

      expect(categoryChip().attributes("aria-pressed")).toBe("true");
    });

    it("zet de categorie aan of uit in het filter", async () => {
      mountChips();

      await categoryChip().trigger("click");

      expect(toggleCategoryVisibility).toHaveBeenCalledWith(legend.id);
    });

    it("geeft de klik niet door aan de omringende link", async () => {
      mountChips();

      await categoryChip().trigger("click");

      expect(parentClick).not.toHaveBeenCalled();
    });
  });

  describe("tagchip", () => {
    it("toont de tag zelf als er geen label is", () => {
      mountChips();

      expect(tagChip().text()).toContain("bike");
    });

    it("toont het standaardicoon als de tag geen eigen icoon heeft", () => {
      mountChips();

      expect(tagChip().findComponent(AppIcon).props("icon")).toBe(
        "mdi-tag-outline",
      );
    });

    it("toont het label in plaats van de tag", () => {
      mountChips({
        tag: { ...bikeTag, label: "Bicycle", description: null },
      });

      expect(tagChip().text()).toBe("Bicycle");
    });

    it("toont het eigen icoon van de tag", () => {
      mountChips({ tag: { ...bikeTag, icon: "mdi-bike" } });

      expect(tagChip().findComponent(AppIcon).props("icon")).toBe("mdi-bike");
    });

    it("toont een vinkje als de tag gekozen is", async () => {
      mountChips();
      await selectBoth();

      expect(tagChip().find('[data-icon="mdi-check"]').exists()).toBe(true);
    });

    it("zet de tag aan of uit in het filter", async () => {
      mountChips();

      await tagChip().trigger("click");

      expect(toggleTag).toHaveBeenCalledWith("bike");
    });

    it("geeft de klik niet door aan de omringende link", async () => {
      mountChips();

      await tagChip().trigger("click");

      expect(parentClick).not.toHaveBeenCalled();
    });

    // In een formulier betekent een klik op een tag iets anders.
    describe("zonder filterfunctie", () => {
      beforeEach(async () => {
        mountChips({ filterable: false });
        await selectBoth();
      });

      it("verandert het filter niet bij een klik", async () => {
        await tagChip().trigger("click");

        expect(toggleTag).not.toHaveBeenCalled();
      });

      it("doet zich niet voor als knop", () => {
        expect(tagChip().attributes("aria-pressed")).toBeUndefined();
      });

      it("toont geen vinkje, ook niet als de tag gekozen is", () => {
        expect(tagChip().find('[data-icon="mdi-check"]').exists()).toBe(false);
      });
    });
  });
});

describe("LegendIndicator", () => {
  function mountIndicator(icon?: string) {
    wrapper = mount(LegendIndicator, {
      props: { legend: { ...legend, icon }, size: 20 },
      global: { stubs, mocks: { getContrastColor } },
    });
  }

  it("toont een gekleurde rechthoek voor een categorie zonder icoon", () => {
    mountIndicator();

    expect(exists(".color-rectangle")).toBe(true);
  });

  it("toont het icoon van een categorie met icoon", () => {
    mountIndicator("mdi-bike");

    expect(wrapper.findComponent(AppIcon).props("icon")).toBe("mdi-bike");
  });
});

describe("online gebruikers", () => {
  // Nep-store met zeven gebruikers die een dag geleden verbonden. De
  // initialen zijn altijd "PP"; de naam is "Person <nummer>".
  const users = ref(
    Array.from({ length: 7 }, (_, i) => ({
      peerId: String(i),
      userId: i,
      username: `user${i}`,
      name: `Person ${i}`,
      connectedAt: 0,
    })),
  );

  beforeEach(() => {
    users.value = users.value.map((user) => ({
      ...user,
      connectedAt: Date.now() - DAY,
    }));
    vi.stubGlobal("useOnlineUsers", () => ({
      displayedOnlineUsers: users,
      displayedUserCount: computed(() => users.value.length),
      getUserDisplayName: (user: { name: string }) => user.name,
      getUserInitials: () => "PP",
      getUserAvatarColor: () => "#424242",
    }));
  });

  describe("avatar", () => {
    function mountAvatar(props: Record<string, unknown> = {}) {
      wrapper = mount(UserAvatar, {
        props: { user: users.value[0]!, ...props },
        global: { stubs },
      });
    }

    function tooltip() {
      return wrapper.findComponent(Tooltip).props("text");
    }

    it("toont de initialen", () => {
      mountAvatar();

      expect(wrapper.text()).toBe("PP");
    });

    // De tooltip noemt hoe lang de gebruiker al online is, in de grootste eenheid.
    it.each([
      { online: DAY, label: "1d geleden" },
      { online: HOUR, label: "1u geleden" },
      { online: MINUTE, label: "1m geleden" },
      { online: 0, label: "zojuist" },
    ])("zegt '$label' na $online ms online", ({ online, label }) => {
      mountAvatar({
        user: { ...users.value[0]!, connectedAt: Date.now() - online },
      });

      expect(tooltip()).toContain(label);
    });

    it("toont geen tooltip als dat is uitgezet", () => {
      mountAvatar({ showTooltip: false });

      expect(tooltip()).toBe("");
    });

    it("schaalt de tekst mee met een grootte die als tekst is opgegeven", () => {
      mountAvatar({ size: "40" });

      // 40% van de grootte, maar minstens 8px
      expect(wrapper.get(".avatar-text").attributes("style")).toContain(
        "font-size: 16px",
      );
    });
  });

  describe("lijst", () => {
    function mountList(props: Record<string, unknown> = {}) {
      wrapper = mount(OnlineUsers, {
        props,
        global: { stubs: { ...stubs, UserAvatar: true } },
      });
    }

    function overflowTooltip() {
      return wrapper.findComponent(Tooltip).props("text");
    }

    // Standaard hoogstens 5 plekken: 4 avatars en een teller voor de rest.
    it("telt de gebruikers die niet passen", () => {
      mountList();

      expect(wrapper.text()).toContain("+3");
    });

    it("noemt de verborgen gebruikers in de tooltip", () => {
      mountList();

      expect(overflowTooltip()).toBe("Person 4, Person 5, Person 6");
    });

    it("noemt na drie verborgen gebruikers alleen het aantal anderen", () => {
      mountList({ maxAvatars: 2 });

      expect(overflowTooltip()).toBe(
        "Person 1, Person 2, Person 3 en 3 anderen",
      );
    });

    it("toont een avatar per gebruiker als ze allemaal passen", async () => {
      mountList();

      users.value = users.value.slice(0, 1);
      await flushPromises();

      expect(wrapper.findAllComponents({ name: "UserAvatar" })).toHaveLength(1);
    });

    // Een klasse van de ouder, zoals een marge, laat zonder gebruikers geen gat.
    it.each([
      { online: 1, rendered: true },
      { online: 0, rendered: false },
    ])(
      "rendert met $online gebruikers online het blok met marge: $rendered",
      ({ online, rendered }) => {
        const everyone = users.value;
        users.value = everyone.slice(0, online);
        try {
          wrapper = mount(OnlineUsers, {
            attrs: { class: "mr-4" },
            global: { stubs: { ...stubs, UserAvatar: true } },
          });

          expect(wrapper.find(".mr-4").exists()).toBe(rendered);
        } finally {
          users.value = everyone;
        }
      },
    );
  });
});

describe("MobileCollapsible", () => {
  beforeEach(() => {
    mobile.value = true;
    wrapper = mount(MobileCollapsible, {
      props: { title: "Legend", modelValue: true },
      slots: { default: "Content" },
      global: {
        stubs: {
          VExpansionPanels: Slot,
          VExpansionPanel: Slot,
          VExpansionPanelTitle: Slot,
          VExpansionPanelText: Slot,
        },
      },
    });
  });

  async function switchToDesktop() {
    mobile.value = false;
    await flushPromises();
  }

  it("toont op mobiel de titel van het paneel", () => {
    expect(wrapper.text()).toContain("Legend");
  });

  it("klapt het paneel dicht bij overschakelen naar desktop", async () => {
    await switchToDesktop();

    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([false]);
  });

  it("toont op desktop alleen de inhoud", async () => {
    await switchToDesktop();

    expect(wrapper.text()).toBe("Content");
  });
});

describe("Intro", () => {
  const EDIT_BUTTON = 'button[aria-label="Introductie bewerken"]';
  const navigate = vi.fn();

  beforeEach(() => {
    navigate.mockReset();
    vi.stubGlobal("navigateTo", navigate);
    vi.stubGlobal("useTitle", vi.fn());
    vi.stubGlobal("useTexts", () => ({
      getText: () => ({
        key: "intro.content",
        text:
          "<h1>Welcome</h1>" +
          '<a href="/kaart/2" target="_blank"><span>Local</span></a>',
        text_type: "rich",
      }),
    }));
    wrapper = mount(Intro, {
      global: {
        mocks: { handleLocalLinks },
        stubs: { ...stubs, TextEditorDialog: Field },
        directives: { tooltip: () => {} },
      },
    });
  });

  it("toont de introductietekst als opgemaakte tekst", () => {
    expect(wrapper.get("h1").text()).toBe("Welcome");
  });

  it("opent een relatieve link binnen de app, ook met target _blank", async () => {
    await wrapper.get("a span").trigger("click");

    expect(navigate).toHaveBeenCalledWith("/kaart/2");
  });

  it("opent de editor met de bewerkknop", async () => {
    await wrapper.get(EDIT_BUTTON).trigger("click");

    expect(wrapper.getComponent(Field).props("modelValue")).toBe(true);
  });

  it("toont bezoekers geen bewerkknop", async () => {
    loggedIn.value = false;
    await flushPromises();

    expect(exists(EDIT_BUTTON)).toBe(false);
  });
});

describe("IssueDetails", () => {
  const navigate = vi.fn();
  const baseIssue = {
    title: "Crossing",
    description: "<p>Details</p>",
    tags: [],
  } as unknown as Issue;

  beforeEach(() => {
    navigate.mockReset();
    vi.stubGlobal("navigateTo", navigate);
    vi.stubGlobal("useTagsApi", () => ({
      getTag: (tag: string) => ({ tag, label: tag }),
    }));
    vi.stubGlobal("useStreetViewEmbeds", useStreetViewEmbeds);
  });

  function mountDetails(issue: Partial<Issue>, extraStubs = {}) {
    wrapper = mount(IssueDetails, {
      props: { issue: { ...baseIssue, ...issue } as Issue },
      global: {
        mocks: { getContrastColor },
        stubs: { ...stubs, ImageViewer: Slot, CategoryChip, ...extraStubs },
      },
    });
  }

  it("toont de titel", () => {
    mountDetails({});

    expect(wrapper.get("h1").text()).toBe("Crossing");
  });

  it("toont de beschrijving", () => {
    mountDetails({});

    expect(wrapper.text()).toContain("Details");
  });

  it("toont een nieuwe beschrijving als het onderwerp verandert", async () => {
    mountDetails({});

    await wrapper.setProps({
      issue: { ...baseIssue, description: "<p>Updated</p>" },
    });

    expect(wrapper.text()).toContain("Updated");
  });

  it("toont de tags", () => {
    mountDetails(
      { tags: ["bike"] },
      { Tag: { template: '<button class="tag">Tag</button>' } },
    );

    expect(exists("button.tag")).toBe(true);
  });

  describe("categorie", () => {
    it("toont nog geen categorie zolang die niet geladen is", () => {
      mountDetails({});

      expect(wrapper.findComponent(CategoryChip).exists()).toBe(false);
    });

    it("toont de categorie zodra die geladen is", async () => {
      mountDetails({});

      await wrapper.setProps({ issue: { ...baseIssue, legend } });

      expect(wrapper.findComponent(CategoryChip).text()).toContain("Routes");
    });
  });

  describe("datum van de laatste wijziging", () => {
    it("toont geen datum als die onbekend is", () => {
      mountDetails({});

      expect(exists("time")).toBe(false);
    });

    // In het Nederlands, zonder voorloopnul, en in Nederlandse tijd: 23:30 UTC
    // in november is in Nederland al de volgende dag.
    it.each([
      { updatedAt: "2026-11-26 23:30:00", text: "27 november 2026" },
      { updatedAt: "2026-03-01 10:00:00", text: "1 maart 2026" },
    ])("toont $updatedAt (UTC) als '$text'", ({ updatedAt, text }) => {
      mountDetails({ updated_at: updatedAt });

      expect(wrapper.get("time").text()).toBe(text);
    });

    it("geeft het tijdstip in UTC mee als machineleesbare datum", () => {
      mountDetails({ updated_at: "2026-11-26 23:30:00" });

      expect(wrapper.get("time").attributes("datetime")).toBe(
        "2026-11-26T23:30:00.000Z",
      );
    });
  });

  describe("links in de beschrijving", () => {
    beforeEach(() => {
      mountDetails({
        description:
          '<a href="/kaart/2?cat=1#detail"><span>Local</span></a>' +
          '<a href="https://example.test">External</a>' +
          `<a href="${window.location.origin}/kaart/3?cat=2#detail">Absolute</a>` +
          '<a href="mailto:info@example.test">Mail</a>' +
          '<a href="#same">Hash</a>',
      });
    });

    /** Klikt op een link zonder dat jsdom echt navigeert. */
    async function clickLink(text: string) {
      const link = wrapper.findAll("a").find((a) => a.text() === text)!;
      link.element.addEventListener(
        "click",
        (event) => event.preventDefault(),
        {
          once: true,
        },
      );
      await link.trigger("click");
    }

    it("opent een relatieve link binnen de app, met query en anker", async () => {
      await wrapper.get("a span").trigger("click");

      expect(navigate).toHaveBeenCalledWith("/kaart/2?cat=1#detail");
    });

    it("gaat bij een bekend onderwerp meteen naar de slug", async () => {
      vi.stubGlobal("useIssues", () => ({ issues: [{ id: 2, slug: "brug" }] }));

      await wrapper.get("a span").trigger("click");

      expect(navigate).toHaveBeenCalledExactlyOnceWith(
        "/kaart/brug?cat=1#detail",
      );
    });

    it("opent een absolute link naar de eigen site binnen de app", async () => {
      await clickLink("Absolute");

      expect(navigate).toHaveBeenCalledWith("/kaart/3?cat=2#detail");
    });

    it("laat een mailto-link aan de browser over", async () => {
      await clickLink("Mail");

      expect(navigate).not.toHaveBeenCalled();
    });

    it("laat een externe link aan de browser over", async () => {
      await clickLink("External");

      expect(navigate).not.toHaveBeenCalled();
    });

    it("laat een link naar een anker op de pagina aan de browser over", async () => {
      await clickLink("Hash");

      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe("opmerkingen", () => {
    const IssueCommentsStub = defineComponent({
      props: ["issueId"],
      template:
        '<div class="issue-comments-stub">Comments for {{ issueId }}</div>',
    });

    beforeEach(() => {
      mountDetails({ id: 42 } as Partial<Issue>, {
        CategoryChip: true,
        IssueComments: IssueCommentsStub,
      });
    });

    it("toont ingelogde gebruikers de opmerkingen bij dit onderwerp", () => {
      expect(wrapper.get(".issue-comments-stub").text()).toBe(
        "Comments for 42",
      );
    });

    it("toont bezoekers geen opmerkingen", async () => {
      loggedIn.value = false;
      await flushPromises();

      expect(exists(".issue-comments-stub")).toBe(false);
    });
  });
});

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

describe("TextEditorDialog", () => {
  const updateText = vi.fn();

  beforeEach(async () => {
    updateText.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("useTexts", () => ({ updateText }));
    wrapper = mount(TextEditor, {
      props: {
        modelValue: true,
        entry: { key: "header", text: "Old", text_type: "plain" },
      },
      global: { stubs: { ...stubs, VTextarea: Field } },
    });
    await wrapper.get("input").setValue("New");
  });

  async function save() {
    await button("Opslaan").trigger("click");
    await flushPromises();
  }

  it("slaat de gewijzigde tekst op onder de sleutel", async () => {
    await save();

    expect(updateText).toHaveBeenCalledWith("header", "New");
  });

  it("meldt dat de tekst is opgeslagen", async () => {
    await save();

    expect(wrapper.emitted("saved")).toHaveLength(1);
  });

  it("toont een foutmelding als opslaan mislukt", async () => {
    updateText.mockRejectedValueOnce(new Error("offline"));

    await save();

    expect(wrapper.text()).toContain("De tekst kon niet worden opgeslagen");
  });

  it("meldt na een mislukte poging niets als opgeslagen", async () => {
    updateText.mockRejectedValueOnce(new Error("offline"));

    await save();

    expect(wrapper.emitted("saved")).toBeUndefined();
  });

  it("sluit met Annuleren", async () => {
    await button("Annuleren").trigger("click");

    expect(wrapper.emitted("update:modelValue")?.at(-1)).toEqual([false]);
  });
});

describe("ImageViewer", () => {
  /** De src van de vergrote foto in de lightbox. */
  function enlargedSrc() {
    return wrapper.get(".dialog-image").attributes("src");
  }

  describe("een foto openen", () => {
    beforeEach(() => {
      // Nep-Image die meteen geladen is, zodat de dialoogbreedte berekend wordt.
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

describe("IssueComments", () => {
  // Nep: de opmerkingen-API (list/create/update/remove), de ingelogde
  // gebruiker, de realtime-verbinding (de test stuurt zelf berichten met
  // sendRealtime) en confirm(). CommentEditor is een invoerveld met de
  // knoppen submit en cancel.
  const ISSUE_ID = 10;
  const alice = { id: 1, name: "Alice", role: "user" };
  const admin = { id: 1, name: "Admin", role: "admin" };

  function comment(fields: Partial<Comment> & { id: number }): Comment {
    return {
      issue_id: ISSUE_ID,
      author_id: 1,
      author_name: "Alice",
      body: `<p>Comment ${fields.id}</p>`,
      created_at: "2026-01-01T10:00:00Z",
      updated_at: null,
      deleted_at: null,
      is_deleted: false,
      ...fields,
    };
  }

  const commentsApi = {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  };
  const confirmDelete = vi.fn();
  let realtimeSubscriber: ((message: unknown) => void) | null;

  const CommentEditorStub = defineComponent({
    name: "CommentEditor",
    props: ["modelValue", "submitText", "loading"],
    emits: ["submit", "cancel", "update:modelValue"],
    template:
      '<div class="comment-editor-stub"><input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" /><button class="submit-btn" @click="$emit(\'submit\', modelValue)">{{ submitText }}</button><button class="cancel-btn" @click="$emit(\'cancel\')">Cancel</button></div>',
  });

  beforeEach(() => {
    Object.values(commentsApi).forEach((mock) => mock.mockReset());
    commentsApi.list.mockResolvedValue([]);
    confirmDelete.mockReset().mockReturnValue(true);
    realtimeSubscriber = null;
    vi.stubGlobal("useCommentsApi", () => commentsApi);
    vi.stubGlobal("useConnectionStatus", () => ({ isConnected: ref(true) }));
    vi.stubGlobal("useStreetViewEmbeds", useStreetViewEmbeds);
    vi.stubGlobal("confirm", confirmDelete);
    vi.stubGlobal("useRealtime", () => ({
      subscribe: (callback: (message: unknown) => void) => {
        realtimeSubscriber = callback;
        return () => {
          realtimeSubscriber = null;
        };
      },
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  async function mountComments(
    comments: Comment[],
    user: typeof alice = alice,
  ) {
    commentsApi.list.mockResolvedValueOnce(comments);
    vi.stubGlobal("useUserSession", () => ({
      loggedIn: ref(true),
      user: ref(user),
    }));
    wrapper = mount(IssueComments, {
      props: { issueId: ISSUE_ID },
      global: {
        stubs: {
          ...stubs,
          ImageViewer: Slot,
          CommentEditor: CommentEditorStub,
        },
      },
    });
    await flushPromises();
  }

  async function sendRealtime(type: string, payload: object) {
    realtimeSubscriber!({ type, payload });
    await flushPromises();
  }

  /** Typt in een editor en verstuurt. */
  async function submitEditor(editor: VueWrapper, body: string) {
    editor.vm.$emit("update:modelValue", body);
    editor.vm.$emit("submit", body);
    await flushPromises();
  }

  /** De editor voor een nieuwe opmerking, onderaan. */
  function newCommentEditor() {
    return wrapper.findAllComponents(CommentEditorStub).at(-1)! as VueWrapper;
  }

  function cardText(index: number) {
    return wrapper.findAll(".comment-card")[index]!.text();
  }

  const EDIT = 'button[aria-label="Opmerking bewerken"]';
  const DELETE = 'button[aria-label="Opmerking verwijderen"]';

  describe("tonen", () => {
    it("laadt de opmerkingen van het onderwerp", async () => {
      await mountComments([]);

      expect(commentsApi.list).toHaveBeenCalledWith(ISSUE_ID);
    });

    it("toont de auteur", async () => {
      await mountComments([comment({ id: 1, author_name: "Alice" })]);

      expect(cardText(0)).toContain("Alice");
    });

    it("toont de tekst", async () => {
      await mountComments([comment({ id: 1, body: "<p>First comment</p>" })]);

      expect(cardText(0)).toContain("First comment");
    });

    it("toont van een verwijderde opmerking alleen de vervangende tekst", async () => {
      await mountComments([
        comment({ id: 2, body: "[deleted comment]", is_deleted: true }),
      ]);

      expect(cardText(0)).toContain("[deleted comment]");
    });

    // Twee woorden: eerste letters; één woord: eerste twee letters; geen naam: ?.
    it.each([
      { name: "Jan de Vries", initials: "JV" },
      { name: "SingleName", initials: "SI" },
      { name: null, initials: "?" },
    ])("toont voor auteur $name de initialen $initials", async (author) => {
      await mountComments([comment({ id: 1, author_name: author.name })]);

      expect(cardText(0)).toContain(author.initials);
    });

    it("toont geen beheerknoppen bij de opmerking van een ander", async () => {
      await mountComments([comment({ id: 1, author_id: 2 })]);

      expect(exists(EDIT)).toBe(false);
    });

    it("laat een beheerder de opmerking van een ander beheren", async () => {
      await mountComments([comment({ id: 1, author_id: 2 })], admin);

      expect(exists(EDIT)).toBe(true);
    });

    it("meldt als de opmerkingen niet geladen kunnen worden", async () => {
      commentsApi.list.mockRejectedValueOnce(new Error("Network error"));

      await mountComments([]);

      expect(wrapper.text()).toContain("Kon opmerkingen niet laden.");
    });

    it("laadt de opmerkingen van een ander onderwerp als dat getoond wordt", async () => {
      await mountComments([]);
      commentsApi.list.mockResolvedValueOnce([
        comment({ id: 5, issue_id: 11, body: "<p>Other issue</p>" }),
      ]);

      await wrapper.setProps({ issueId: 11 });
      await flushPromises();

      expect(cardText(0)).toContain("Other issue");
    });
  });

  describe("plaatsen", () => {
    const created = comment({ id: 3, body: "<p>Brand new</p>" });

    // Er staat al een opmerking; de nieuwe komt eronder.
    beforeEach(() => mountComments([comment({ id: 1 })]));

    it("stuurt de nieuwe opmerking naar de server", async () => {
      commentsApi.create.mockResolvedValueOnce(created);

      await submitEditor(newCommentEditor(), "<p>Brand new</p>");

      expect(commentsApi.create).toHaveBeenCalledWith(
        ISSUE_ID,
        "<p>Brand new</p>",
      );
    });

    it("toont de nieuwe opmerking", async () => {
      commentsApi.create.mockResolvedValueOnce(created);

      await submitEditor(newCommentEditor(), "<p>Brand new</p>");

      expect(cardText(1)).toContain("Brand new");
    });

    it("meldt dat de opmerking geplaatst is", async () => {
      commentsApi.create.mockResolvedValueOnce(created);

      await submitEditor(newCommentEditor(), "<p>Brand new</p>");

      expect(showSuccess).toHaveBeenCalledWith("Opmerking geplaatst");
    });

    it("meldt als plaatsen mislukt", async () => {
      commentsApi.create.mockRejectedValueOnce(new Error("Create failed"));

      await submitEditor(newCommentEditor(), "<p>Failing comment</p>");

      expect(showError).toHaveBeenCalledWith("Kon opmerking niet plaatsen");
    });
  });

  describe("bewerken", () => {
    const updated = comment({
      id: 1,
      body: "<p>Updated text</p>",
      updated_at: "2026-01-01T14:00:00Z",
    });

    beforeEach(async () => {
      await mountComments([comment({ id: 1, body: "<p>First comment</p>" })]);
      await wrapper.get(EDIT).trigger("click");
    });

    /** De editor in de opmerking die bewerkt wordt. */
    function editEditor() {
      return wrapper
        .get(".comment-card")
        .findComponent(CommentEditorStub) as VueWrapper;
    }

    it("toont een editor in de opmerking", () => {
      expect(editEditor().exists()).toBe(true);
    });

    it("stuurt de gewijzigde tekst naar de server", async () => {
      commentsApi.update.mockResolvedValueOnce(updated);

      await submitEditor(editEditor(), "<p>Updated text</p>");

      expect(commentsApi.update).toHaveBeenCalledWith(1, "<p>Updated text</p>");
    });

    it("toont de gewijzigde tekst", async () => {
      commentsApi.update.mockResolvedValueOnce(updated);

      await submitEditor(editEditor(), "<p>Updated text</p>");

      expect(cardText(0)).toContain("Updated text");
    });

    it("meldt dat de opmerking gewijzigd is", async () => {
      commentsApi.update.mockResolvedValueOnce(updated);

      await submitEditor(editEditor(), "<p>Updated text</p>");

      expect(showSuccess).toHaveBeenCalledWith("Opmerking gewijzigd");
    });

    it("meldt als wijzigen mislukt", async () => {
      commentsApi.update.mockRejectedValueOnce(new Error("Update failed"));

      await submitEditor(editEditor(), "<p>Failed edit</p>");

      expect(showError).toHaveBeenCalledWith("Kon opmerking niet wijzigen");
    });

    it("sluit de editor met annuleren", async () => {
      await wrapper.get(".comment-card .cancel-btn").trigger("click");

      expect(wrapper.find(".comment-card .comment-editor-stub").exists()).toBe(
        false,
      );
    });
  });

  describe("verwijderen", () => {
    beforeEach(() => mountComments([comment({ id: 1 })]));

    async function clickDelete() {
      await wrapper.get(DELETE).trigger("click");
      await flushPromises();
    }

    it("vraagt eerst om bevestiging", async () => {
      confirmDelete.mockReturnValueOnce(false);

      await clickDelete();

      expect(commentsApi.remove).not.toHaveBeenCalled();
    });

    it("verwijdert de opmerking na bevestiging", async () => {
      commentsApi.remove.mockResolvedValueOnce({ id: 1, soft: true });

      await clickDelete();

      expect(commentsApi.remove).toHaveBeenCalledWith(1);
    });

    it("toont een zacht verwijderde opmerking als verwijderd", async () => {
      commentsApi.remove.mockResolvedValueOnce({ id: 1, soft: true });

      await clickDelete();

      expect(cardText(0)).toContain("[opmerking verwijderd]");
    });

    it("meldt dat de opmerking verwijderd is", async () => {
      commentsApi.remove.mockResolvedValueOnce({ id: 1, soft: true });

      await clickDelete();

      expect(showSuccess).toHaveBeenCalledWith("Opmerking verwijderd");
    });

    it("meldt als verwijderen mislukt", async () => {
      commentsApi.remove.mockRejectedValueOnce(new Error("Delete failed"));

      await clickDelete();

      expect(showError).toHaveBeenCalledWith("Kon opmerking niet verwijderen");
    });
  });

  describe("live bijwerken", () => {
    const live = comment({
      id: 4,
      author_id: 3,
      author_name: "Charlie",
      body: "<p>Live comment</p>",
    });

    beforeEach(async () => {
      // Er staat al een opmerking; de live opmerking komt eronder.
      await mountComments([comment({ id: 1 })]);
      await sendRealtime("comment-created", live);
    });

    it("toont een opmerking die elders geplaatst is", () => {
      expect(cardText(1)).toContain("Live comment");
    });

    it("toont een opmerking die elders gewijzigd is", async () => {
      await sendRealtime("comment-modified", {
        ...live,
        body: "<p>Modified live</p>",
      });

      expect(cardText(1)).toContain("Modified live");
    });

    it("toont een opmerking die elders zacht verwijderd is als verwijderd", async () => {
      await sendRealtime("comment-deleted", {
        id: live.id,
        issue_id: ISSUE_ID,
        soft: true,
      });

      expect(exists(".comment-deleted")).toBe(true);
    });

    it("haalt een opmerking weg die elders definitief verwijderd is", async () => {
      await sendRealtime("comment-deleted", {
        id: live.id,
        issue_id: ISSUE_ID,
        soft: false,
      });

      expect(wrapper.text()).not.toContain("Live comment");
    });
  });
});

describe("CommentEditor", () => {
  // QuillEditor is nep: getQuill geeft een Quill met een lege inhoud en de
  // cursor vooraan; insertEmbed registreert wat er ingevoegd wordt.
  const quill = {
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
    wrapper = mount(CommentEditor, {
      props: { modelValue: "", ...props },
      global: {
        stubs: {
          ...stubs,
          QuillEditor: defineComponent({
            methods: { getQuill: () => quill },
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

    await button("Annuleren").trigger("click");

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

describe("LinkDialog", () => {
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
    wrapper = mount(LinkDialog, {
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

describe("StreetViewDialog", () => {
  const fetchMock = vi.fn();
  const STREET_VIEW_URL = "https://maps.app.goo.gl/success";

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("$fetch", fetchMock);
    wrapper = mount(StreetViewDialog, {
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
