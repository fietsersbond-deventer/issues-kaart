// @vitest-environment jsdom
//
// IssueDetails: de weergave van een onderwerp. Echt: de component, CategoryChip,
// handleLocalLinks en useStreetViewEmbeds. Mocks: Vuetify, de tags en navigateTo.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enableAutoUnmount,
  mount,
  flushPromises,
  type VueWrapper,
} from "@vue/test-utils";
import { defineComponent, ref } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import AppIcon from "../../../app/components/AppIcon.vue";
import CategoryChip from "../../../app/components/category/CategoryChip.vue";
import IssueDetails from "../../../app/components/issue/IssueDetails.vue";
import { getContrastColor } from "../../../app/utils/getContrastColor";
import { formatDbTimestamp } from "../../../app/utils/formatDbTimestamp";
import { parseDbTimestamp } from "../../../app/utils/parseDbTimestamp";
import { handleLocalLinks } from "../../../app/utils/handleLocalLinks";
import { useStreetViewEmbeds } from "../../../app/composables/useStreetViewEmbeds";
import type { Issue } from "../../../shared/types/Issue";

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
};

const category = {
  id: 1,
  name: "Routes",
  description: "Safe routes",
  color: "#123456",
  created_at: "2026-01-01",
};

const loggedIn = ref(true);
let wrapper: VueWrapper;

enableAutoUnmount(afterEach);

beforeEach(() => {
  vueGlobals();
  loggedIn.value = true;
  vi.stubGlobal("getContrastColor", getContrastColor);
  vi.stubGlobal("formatDbTimestamp", formatDbTimestamp);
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
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function exists(selector: string) {
  return wrapper.find(selector).exists();
}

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

      await wrapper.setProps({ issue: { ...baseIssue, category } });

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
