// @vitest-environment jsdom
//
// De socialmediapreview van een onderwerp.
// Mocks: useHead onthoudt de callback, zodat de test de actuele metadata kan lezen;
// useRequestURL staat op https://example.test.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { vueGlobals } from "../helpers/vue";
import type { Issue } from "../../shared/types/Issue";
import { useIssueOpenGraph } from "../../app/composables/useIssueOpenGraph";

const ORIGIN = "https://example.test";

/** De afmetingen die useIssueOpenGraph aan elke afbeeldings-URL toevoegt. */
const IMAGE_SIZE = "width=1200&height=630&maxBytes=1000000";

beforeEach(() => {
  vueGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Head = {
  title?: string;
  meta?: Array<{ property?: string; name?: string; content: string }>;
};

let renderHead: () => Head;

/** Vervangt useHead e.d. en registreert de socialmediapreview voor `source`. */
function registerOpenGraph(source: Parameters<typeof useIssueOpenGraph>[0]) {
  vi.stubGlobal("useHead", (callback: () => Head) => {
    renderHead = callback;
  });
  vi.stubGlobal("useRequestURL", () => new URL(`${ORIGIN}/kaart/1`));
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: { organization: { name: "Test Organization" } },
  }));
  useIssueOpenGraph(source);
}

/** De inhoud van een metatag, gezocht op `property` (og:) of `name`. */
function metaContent(key: string) {
  return renderHead().meta?.find(
    (meta) => meta.property === key || meta.name === key,
  )?.content;
}

function issue(fields: Partial<Issue>) {
  return { id: 1, title: "Issue", description: "", ...fields } as Issue;
}

describe("socialmediapreview van een onderwerp", () => {
  it("voegt de afbeelding toe met de afmetingen voor previews", () => {
    registerOpenGraph(issue({ imageUrl: "/api/issues/1/image" }));
    expect(metaContent("og:image")).toBe(
      `${ORIGIN}/api/issues/1/image?${IMAGE_SIZE}`,
    );
  });

  it("noemt geen breedte of hoogte van de afbeelding", () => {
    registerOpenGraph(issue({ imageUrl: "/api/issues/1/image" }));
    expect(metaContent("og:image:width")).toBeUndefined();
    expect(metaContent("og:image:height")).toBeUndefined();
  });

  it("gebruikt de omschrijving zonder HTML", () => {
    registerOpenGraph(issue({ description: "<p>Hello</p>" }));
    expect(metaContent("description")).toBe("Hello");
  });

  it("gebruikt 'Onderwerp' als titel als het onderwerp geen titel heeft", () => {
    registerOpenGraph(issue({ title: "" }));
    expect(renderHead().title).toBe("Onderwerp");
  });

  it("heeft geen afbeelding als het onderwerp geen afbeelding heeft", () => {
    registerOpenGraph(issue({ imageUrl: null }));
    expect(metaContent("og:image")).toBeUndefined();
  });

  describe("bij een wisselend onderwerp", () => {
    const current = ref<Issue | null>(null);

    beforeEach(() => {
      current.value = null;
      registerOpenGraph(current);
    });

    it("is leeg zolang er geen onderwerp is", () => {
      expect(renderHead()).toEqual({});
    });

    it("plakt de afmetingen achter een bestaande query van de afbeelding", () => {
      current.value = issue({ imageUrl: "/api/issues/1/image?v=first" });
      expect(metaContent("og:image")).toBe(
        `${ORIGIN}/api/issues/1/image?v=first&${IMAGE_SIZE}`,
      );
    });

    it("toont de nieuwe afbeelding als die verandert", () => {
      current.value = issue({ imageUrl: "/api/issues/1/image?v=first" });
      current.value = issue({ imageUrl: "/api/issues/1/image?v=changed" });

      const expected = `${ORIGIN}/api/issues/1/image?v=changed&${IMAGE_SIZE}`;
      expect(metaContent("og:image")).toBe(expected);
      expect(metaContent("twitter:image")).toBe(expected);
    });

    it("toont de URL en afbeelding van een ander geselecteerd onderwerp", () => {
      current.value = issue({ slug: "first", imageUrl: "/api/issues/1/image" });
      current.value = issue({
        id: 2,
        slug: "second",
        imageUrl: "/api/issues/2/image",
      });

      expect(metaContent("og:url")).toBe(`${ORIGIN}/kaart/second`);
      expect(metaContent("twitter:image")).toBe(
        `${ORIGIN}/api/issues/2/image?${IMAGE_SIZE}`,
      );
    });

    it("wordt weer leeg als het onderwerp wordt gewist", () => {
      current.value = issue({ imageUrl: "/api/issues/1/image" });
      current.value = null;
      expect(renderHead()).toEqual({});
    });
  });
});
