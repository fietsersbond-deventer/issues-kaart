// Tests voor validateHTML: de servercontrole op ingevoerde tekst per teksttype
// (rich, plain of url). De opschoning van rijke tekst zelf staat in
// sanitizeHtml.test.ts; hier alleen dat die voor "rich" wordt gebruikt.
import { describe, expect, it } from "vitest";
import { validateHTML } from "../../server/utils/validateHTML";

describe("validateHTML", () => {
  describe("rijke tekst", () => {
    it("behoudt toegestane opmaak", () => {
      const html = "<p>Een <strong>belangrijke</strong> tekst.</p>";
      expect(validateHTML(html, "rich")).toBe(html);
    });

    it("behoudt een H1 voor de titel van de introductie", () => {
      expect(validateHTML("<h1>Welkom</h1>", "rich")).toBe("<h1>Welkom</h1>");
    });

    it("behoudt het lijsttype dat de Quill-editor op een lijstitem zet", () => {
      const html = '<ol><li data-list="bullet">Eerste item</li></ol>';
      expect(validateHTML(html, "rich")).toBe(html);
    });

    it("verwijdert scripts", () => {
      expect(
        validateHTML("<p>Tekst</p><script>alert('xss')</script>", "rich"),
      ).toBe("<p>Tekst</p>");
    });
  });

  describe("platte tekst", () => {
    it("verwijdert alle HTML maar behoudt de tekst buiten scripts", () => {
      expect(
        validateHTML(
          "<strong>Kop</strong><em>tekst</em><script>alert('xss')</script>",
          "plain",
        ),
      ).toBe("Koptekst");
    });
  });

  describe("URL", () => {
    it.each([
      { url: "https://example.com" },
      { url: "mailto:contact@example.com" },
    ])("staat $url toe", ({ url }) => {
      expect(validateHTML(url, "url")).toBe(url);
    });

    it("weigert een javascript-URL", () => {
      expect(() => validateHTML("javascript:alert('xss')", "url")).toThrow(
        "Invalid URL protocol",
      );
    });
  });
});
