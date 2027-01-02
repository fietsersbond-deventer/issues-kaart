// @vitest-environment jsdom
//
// Tests voor de afdrukpagina van een selectie (pages/lijst/afdrukken.vue). Echt
// zijn: de pagina, de afdrukonderdelen, QrCode en de composables voor kolommen,
// papier en onderwerpen (met echte sessionStorage en localStorage van jsdom).
//
// Gemockt zijn: Vuetify, $fetch, useHead en renderIssueMapImages, dat voor
// onderwerp 2 een vast kaartje maakt.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { computed, defineComponent, reactive, type Ref } from "vue";
import { vueGlobals } from "../../helpers/vue";
import { Slot, uiStubs } from "../../helpers/ui";
import PrintToolbar from "../../../app/components/print/PrintToolbar.vue";
import PrintTable from "../../../app/components/print/PrintTable.vue";
import PrintIssueRow from "../../../app/components/print/PrintIssueRow.vue";
import { usePrintIssues } from "../../../app/composables/usePrintIssues";
import { usePrintMapImages } from "../../../app/composables/usePrintMapImages";
import { useIssueSelection } from "../../../app/composables/useIssueSelection";
import { usePrintColumns } from "../../../app/composables/usePrintColumns";
import { usePrintOrientation } from "../../../app/composables/usePrintOrientation";
import PrintPage from "../../../app/pages/lijst/afdrukken.vue";
import QrCode from "../../../app/components/QrCode.vue";
import { getContrastColor } from "../../../app/utils/getContrastColor";
import { formatDbTimestamp } from "../../../app/utils/formatDbTimestamp";
import { useFilterQuery } from "../../../app/composables/useFilterQuery";
import { useListQuery } from "../../../app/composables/useListQuery";

const stubs = {
  ...uiStubs,
  VProgressCircular: true,
};

const route = reactive({
  path: "/lijst",
  query: {} as Record<string, string>,
});

const ORGANIZATION_NAME = "Fietsersbond Testafdeling";
const wrappers: VueWrapper[] = [];

beforeEach(() => {
  vueGlobals();
  vi.useFakeTimers();
  vi.stubGlobal("useTitle", vi.fn());
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { organization: { name: ORGANIZATION_NAME } },
  }));
  vi.stubGlobal("formatDbTimestamp", formatDbTimestamp);
  route.query = {};
  vi.stubGlobal("useRoute", () => route);
  vi.stubGlobal("useFilterQuery", useFilterQuery);
  vi.stubGlobal("useListQuery", useListQuery);
  vi.stubGlobal("useIssueSelection", useIssueSelection);
  vi.stubGlobal("storeToRefs", (x: unknown) => x);
  sessionStorage.clear();
  localStorage.clear();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  wrappers.splice(0).forEach((w) => w.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function buttonWithTextIn(root: VueWrapper, text: string) {
  return root.findAll("button").find((b) => b.text().includes(text))!;
}

describe("afdrukpagina", () => {
  const MAP_IMAGE = "data:image/png;base64,map";
  const ORIGIN = "https://example.test";

  /** Met categorie, tags, afbeelding en samenvatting. */
  const printedParking = {
    id: 2,
    slug: "parking",
    title: "Parking",
    category_id: 1,
    // "bike" heeft een eigen label en icoon, "cafe" geen van beide.
    tags: ["bike", "cafe"],
    imageUrl: "/api/issues/2/image?v=1",
    updated_at: "2026-11-20 10:00:00",
    excerpt: "Fietsen staan overal",
    geometry: { type: "Point", coordinates: [6.1, 52.2] },
    lastComment: {
      excerpt: "Gemeente zegt toe",
      author_name: "Jan",
      created_at: "2026-11-12 09:00:00",
      count: 4,
    },
  };
  /** Zonder slug, met een onbekende categorie en zonder samenvatting. */
  const printedCrossing = {
    id: 1,
    slug: "",
    title: "Safe crossing",
    category_id: 9,
    tags: [],
    imageUrl: null,
    updated_at: "invalid",
    excerpt: "",
    geometry: { type: "Point", coordinates: [6.1, 52.2] },
    lastComment: null,
  };

  let fetchIssues: ReturnType<typeof vi.fn>;
  /** De onderwerpen waarvoor renderIssueMapImages een kaartje moest maken. */
  let mapRequests: number[][];
  let printWrapper: VueWrapper;
  let head: Ref<{ style: { textContent: string }[] }>;
  const originalDecode = HTMLImageElement.prototype.decode;

  beforeEach(() => {
    sessionStorage.setItem("issue-selected-ids", "[2,1]");
    fetchIssues = vi.fn().mockResolvedValue([printedParking, printedCrossing]);
    mapRequests = [];
    vi.stubGlobal(
      "renderIssueMapImages",
      async (
        issues: { id: number }[],
        { onImage }: { onImage: (id: number, url: string) => void },
      ) => {
        mapRequests.push(issues.map(({ id }) => id));
        onImage(2, MAP_IMAGE);
      },
    );
  });

  afterEach(() => {
    HTMLImageElement.prototype.decode = originalDecode;
  });

  async function mountPrintPage() {
    vi.stubGlobal("$fetch", fetchIssues);
    vi.stubGlobal("definePageMeta", vi.fn());
    vi.stubGlobal("usePrintColumns", usePrintColumns);
    vi.stubGlobal("usePrintOrientation", usePrintOrientation);
    vi.stubGlobal("usePrintIssues", usePrintIssues);
    vi.stubGlobal("usePrintMapImages", usePrintMapImages);
    vi.stubGlobal("useHead", (input: () => never) => {
      head = computed(input);
    });
    vi.stubGlobal("getContrastColor", getContrastColor);
    vi.stubGlobal("useTagsApi", () => ({
      getTag: (tag: string) =>
        tag === "bike"
          ? { tag, label: "Fiets", icon: "mdi-bike", internal: false }
          : { tag, label: "", icon: null, internal: tag === "check" },
    }));
    vi.stubGlobal("useCategories", () => ({
      getCategory: (id: number) =>
        id === 1
          ? { id: 1, name: "Routes", color: "#ffffff", icon: "mdi-road" }
          : undefined,
    }));
    vi.stubGlobal("useRuntimeConfig", () => ({
      public: { organization: { name: "Fietsersbond Deventer" } },
    }));
    vi.stubGlobal("useRequestURL", () => new URL(`${ORIGIN}/lijst`));
    printWrapper = mount(PrintPage, {
      global: {
        components: { QrCode, PrintToolbar, PrintTable, PrintIssueRow },
        stubs: {
          ...stubs,
          VChipGroup: defineComponent({
            name: "VChipGroup",
            props: ["modelValue"],
            emits: ["update:modelValue"],
            template: "<div><slot /></div>",
          }),
          VChip: Slot,
          AppIcon: defineComponent({
            props: { icon: String, svg: Boolean },
            template:
              '<i class="app-icon" :data-icon="icon" :data-svg="svg" />',
          }),
          VBtnToggle: defineComponent({
            name: "VBtnToggle",
            props: ["modelValue"],
            emits: ["update:modelValue"],
            template: "<div><slot /></div>",
          }),
          VProgressLinear: true,
          VProgressCircular: true,
        },
      },
    });
    wrappers.push(printWrapper);
    await flushPromises();
  }

  /** De CSS voor de afgedrukte pagina die de pagina via useHead toevoegt. */
  function pageStyle() {
    return head.value.style[0]!.textContent;
  }

  async function chooseColumns(columns: string[]) {
    printWrapper
      .getComponent({ name: "VChipGroup" })
      .vm.$emit("update:modelValue", columns);
    await flushPromises();
  }

  async function chooseOrientation(orientation: string) {
    printWrapper
      .getComponent({ name: "VBtnToggle" })
      .vm.$emit("update:modelValue", orientation);
    await flushPromises();
  }

  function columnTitles() {
    return printWrapper.findAll("th").map((th) => th.text());
  }

  function rows() {
    return printWrapper.findAll("tbody tr");
  }

  describe("laden", () => {
    it("haalt de geselecteerde onderwerpen op", async () => {
      await mountPrintPage();
      expect(fetchIssues).toHaveBeenCalledWith("/api/issues/print", {
        query: { ids: "2,1" },
      });
    });

    it("meldt dat er niets is geselecteerd en toont geen tabel", async () => {
      sessionStorage.clear();
      await mountPrintPage();
      expect(printWrapper.text()).toContain(
        "Er zijn geen onderwerpen geselecteerd",
      );
      expect(printWrapper.find("table").exists()).toBe(false);
    });

    it("meldt dat de onderwerpen niet geladen konden worden en maakt geen kaartjes", async () => {
      fetchIssues.mockRejectedValue(new Error("401"));
      await mountPrintPage();
      expect(printWrapper.text()).toContain(
        "De onderwerpen konden niet worden geladen",
      );
      expect(mapRequests).toEqual([]);
    });
  });

  describe("kop en papier", () => {
    it("toont de naam van de afdeling in de kop", async () => {
      await mountPrintPage();
      expect(printWrapper.get("h1").text()).toBe(
        "Fietsersbond Deventer – Onderwerpen",
      );
    });

    it("noemt het aantal onderwerpen", async () => {
      await mountPrintPage();
      expect(printWrapper.text()).toContain("2 onderwerpen");
    });

    it("drukt standaard liggend af", async () => {
      await mountPrintPage();
      expect(pageStyle()).toContain("size: A4 landscape");
      expect(printWrapper.find(".print-sheet--landscape").exists()).toBe(true);
    });

    it("drukt staand af als dat gekozen is en onthoudt die keuze", async () => {
      await mountPrintPage();
      await chooseOrientation("portrait");
      expect(pageStyle()).toContain("size: A4 portrait");
      expect(printWrapper.find(".print-sheet--portrait").exists()).toBe(true);
      expect(localStorage.getItem("print-orientation")).toBe("portrait");
    });
  });

  describe("standaardkolommen", () => {
    it("toont foto, onderwerp en QR-code", async () => {
      await mountPrintPage();
      expect(columnTitles()).toEqual(["Foto", "Onderwerp", "QR-code"]);
    });

    it("toont in de kolom Onderwerp titel, wijzigingsdatum en samenvatting, in die volgorde", async () => {
      await mountPrintPage();
      const title = rows()[0]!.get(".print-col-title a");
      expect(
        [...title.element.children].map(
          (child) => child.className || child.tagName,
        ),
      ).toEqual(["STRONG", "print-date", "print-excerpt"]);
      expect(title.text()).toContain("Gewijzigd op 20 november 2026");
      expect(title.get(".print-excerpt").text()).toBe("Fietsen staan overal");
    });

    it("laat de samenvatting weg als een onderwerp er geen heeft", async () => {
      await mountPrintPage();
      expect(rows()[1]!.find(".print-excerpt").exists()).toBe(false);
    });

    it("laat elke cel naar het onderwerp linken zonder het adres te tonen", async () => {
      await mountPrintPage();
      const row = rows()[0]!;
      expect(row.text()).not.toContain("https://");
      expect(
        row.findAll("td").map((td) => td.get("a").attributes("href")),
      ).toEqual(Array(3).fill(`${ORIGIN}/kaart/parking`));
    });

    it("linkt met het nummer als een onderwerp geen slug heeft", async () => {
      await mountPrintPage();
      expect(rows()[1]!.get("a").attributes("href")).toBe(`${ORIGIN}/kaart/1`);
    });

    it("toont de foto als miniatuur van 300×300", async () => {
      await mountPrintPage();
      expect(rows()[0]!.get("img").attributes("src")).toBe(
        "/api/issues/2/image?v=1&width=300&height=300",
      );
    });

    it("toont een QR-code met het adres van het onderwerp", async () => {
      await mountPrintPage();
      const qrCode = rows()[0]!.get(".qr-code");
      expect(qrCode.attributes("aria-label")).toBe(
        `QR-code: ${ORIGIN}/kaart/parking`,
      );
      expect(qrCode.find("svg").exists()).toBe(true);
    });

    it("maakt geen kaartjes zolang die kolom niet gekozen is", async () => {
      await mountPrintPage();
      expect(mapRequests).toEqual([]);
    });
  });

  describe("gekozen kolommen", () => {
    const chosen = ["notes", "id", "category", "tags", "map"];

    it("toont de gekozen kolommen in de vaste afdrukvolgorde", async () => {
      await mountPrintPage();
      await chooseColumns(chosen);
      expect(columnTitles()).toEqual([
        "Nummer",
        "Categorie en tags",
        "Kaartje",
        "Notities",
      ]);
    });

    it("onthoudt de gekozen kolommen", async () => {
      await mountPrintPage();
      await chooseColumns(chosen);
      expect(JSON.parse(localStorage.getItem("print-columns")!)).toEqual(
        chosen,
      );
    });

    it("toont de categorie en tags, met het label of anders de naam van de tag", async () => {
      await mountPrintPage();
      await chooseColumns(chosen);
      expect(rows()[0]!.get(".print-category").text()).toBe("Routes");
      expect(
        rows()[0]!
          .findAll(".print-tag")
          .map((tag) => tag.text()),
      ).toEqual(["Fiets", "cafe"]);
    });

    it("toont de iconen van categorie en tags, met een standaardicoon voor een tag zonder icoon", async () => {
      await mountPrintPage();
      await chooseColumns(chosen);
      expect(
        rows()[0]!
          .findAll(".print-col-categories .app-icon")
          .map((icon) => icon.attributes("data-icon")),
      ).toEqual(["mdi-road", "mdi-bike", "mdi-tag-outline"]);
    });

    it("tekent de iconen als SVG, zodat de browser ze ook in een PDF zet", async () => {
      await mountPrintPage();
      await chooseColumns(chosen);
      expect(
        rows()[0]!
          .findAll(".print-col-categories .app-icon")
          .map((icon) => icon.attributes("data-svg")),
      ).toEqual(["true", "true", "true"]);
    });

    it("toont alleen de categorie als tags niet gekozen zijn", async () => {
      await mountPrintPage();
      await chooseColumns(["category"]);
      expect(columnTitles()).toEqual(["Categorie"]);
      expect(rows()[0]!.get(".print-category").text()).toBe("Routes");
      expect(rows()[0]!.find(".print-tag").exists()).toBe(false);
    });

    it("toont alleen de tags als de categorie niet gekozen is", async () => {
      await mountPrintPage();
      await chooseColumns(["tags"]);
      expect(columnTitles()).toEqual(["Tags"]);
      expect(rows()[0]!.find(".print-category").exists()).toBe(false);
      expect(rows()[0]!.findAll(".print-tag")).toHaveLength(2);
    });

    describe("met een interne tag", () => {
      beforeEach(() => {
        fetchIssues.mockResolvedValue([
          { ...printedParking, tags: ["bike", "check"] },
          printedCrossing,
        ]);
      });

      it.each([
        { columns: ["tags"], tags: ["Fiets"], title: "Tags" },
        { columns: ["internalTags"], tags: ["check"], title: "Tags" },
        {
          columns: ["category", "internalTags"],
          tags: ["check"],
          title: "Categorie en tags",
        },
        {
          columns: ["category", "tags", "internalTags"],
          tags: ["Fiets", "check"],
          title: "Categorie en tags",
        },
      ])(
        "toont met de keuze $columns in één kolom de tags $tags",
        async ({ columns, tags, title }) => {
          await mountPrintPage();
          await chooseColumns(columns);
          expect(columnTitles()).toEqual([title]);
          expect(
            rows()[0]!
              .findAll(".print-tag")
              .map((tag) => tag.text()),
          ).toEqual(tags);
        },
      );

      it("biedt de keuze Interne tags aan", async () => {
        await mountPrintPage();
        expect(printWrapper.get(".print-toolbar").text()).toContain(
          "Interne tags",
        );
      });
    });

    it("biedt de keuze Interne tags niet aan als geen onderwerp er een heeft", async () => {
      await mountPrintPage();
      expect(printWrapper.get(".print-toolbar").text()).not.toContain(
        "Interne tags",
      );
    });

    it("laat de categorie weg als die niet bestaat", async () => {
      await mountPrintPage();
      await chooseColumns(chosen);
      expect(rows()[1]!.find(".print-category").exists()).toBe(false);
    });

    it("toont de laatste opmerking met auteur, datum en aantal opmerkingen", async () => {
      await mountPrintPage();
      await chooseColumns(["comment"]);
      expect(columnTitles()).toEqual(["Laatste opmerking"]);
      const comment = rows()[0]!.get(".print-col-comment");
      expect(comment.get(".print-comment").text()).toBe("Gemeente zegt toe");
      expect(comment.get(".print-comment-meta").text()).toBe(
        "Jan, 12 november 2026 · 4 opmerkingen",
      );
    });

    it("laat de kolom Laatste opmerking leeg voor een onderwerp zonder opmerkingen", async () => {
      await mountPrintPage();
      await chooseColumns(["comment"]);
      expect(rows()[1]!.get(".print-col-comment").text()).toBe("");
    });

    it("meldt een opmerking zonder tekst en telt één opmerking enkelvoudig", async () => {
      fetchIssues.mockResolvedValue([
        {
          ...printedParking,
          lastComment: {
            excerpt: "",
            author_name: null,
            created_at: "2026-11-12 09:00:00",
            count: 1,
          },
        },
      ]);
      await mountPrintPage();
      await chooseColumns(["comment"]);
      const comment = rows()[0]!.get(".print-col-comment");
      expect(comment.get(".print-comment").text()).toBe("(zonder tekst)");
      expect(comment.get(".print-comment-meta").text()).toBe(
        "12 november 2026 · 1 opmerking",
      );
    });

    it("biedt de kolom Laatste opmerking alleen aan als een onderwerp opmerkingen heeft", async () => {
      await mountPrintPage();
      expect(printWrapper.get(".print-toolbar").text()).toContain(
        "Laatste opmerking",
      );
    });

    it("laat de kolom Laatste opmerking weg zonder opmerkingen, maar onthoudt de keuze", async () => {
      fetchIssues.mockResolvedValue([printedCrossing]);
      await mountPrintPage();
      await chooseColumns(["comment", "id"]);
      expect(printWrapper.get(".print-toolbar").text()).not.toContain(
        "Laatste opmerking",
      );
      expect(columnTitles()).toEqual(["Nummer"]);
      await chooseColumns(["notes"]);
      expect(JSON.parse(localStorage.getItem("print-columns")!)).toEqual([
        "notes",
        "comment",
      ]);
    });

    it("houdt de kolom Notities vrij om in te schrijven", async () => {
      await mountPrintPage();
      await chooseColumns(chosen);
      expect(rows()[0]!.get(".print-col-notes").find("a").exists()).toBe(false);
    });

    it("maakt kaartjes voor de onderwerpen met een bekende categorie en toont ze", async () => {
      await mountPrintPage();
      await chooseColumns(chosen);
      // Onderwerp 1 heeft een onbekende categorie en dus geen kaartstijl.
      expect(mapRequests).toEqual([[2]]);
      expect(rows()[0]!.get(".print-col-map img").attributes("src")).toBe(
        MAP_IMAGE,
      );
    });

    it("maakt de kaartjes maar één keer, ook als de kolom opnieuw wordt gekozen", async () => {
      await mountPrintPage();
      await chooseColumns(["map"]);
      await chooseColumns([]);
      await chooseColumns(["map"]);
      expect(mapRequests).toHaveLength(1);
    });
  });

  describe("afdrukken", () => {
    it("wacht op de afbeeldingen en drukt ook af als een afbeelding niet laadt", async () => {
      const decode = vi.fn().mockRejectedValue(new Error("broken"));
      HTMLImageElement.prototype.decode = decode;
      const print = vi.fn();
      vi.stubGlobal("print", print);
      await mountPrintPage();
      await buttonWithTextIn(printWrapper, "Afdrukken").trigger("click");
      await flushPromises();
      expect(decode).toHaveBeenCalled();
      expect(print).toHaveBeenCalledTimes(1);
    });
  });
});
