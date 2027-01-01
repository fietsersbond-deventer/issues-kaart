// Tests voor sanitizeHtml: de opschoning op de server van HTML uit de
// Quill-editor. Toegestaan is alleen wat de editor kan maken, plus iframes
// van Google Maps en het Street View-blok. Alles is echt; er is niets gemockt.
import { describe, it, expect } from "vitest";
import { sanitizeHtml } from "../../shared/utils/sanitizeHtml";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const MAPS_EMBED = "https://www.google.com/maps/embed?pb=123";

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("sanitizeHtml", () => {
  describe("opmaak uit de editor", () => {
    it("behoudt koppen, alinea's, vet en cursief", () => {
      const html =
        "<h2>Title</h2><p>Content with <strong>bold</strong> and <em>italic</em> text</p>";
      expect(sanitizeHtml(html)).toBe(html);
    });

    it("behoudt lijsten", () => {
      const html =
        "<ul><li>Item 1</li><li>Item 2</li></ul><ol><li>First</li><li>Second</li></ol>";
      expect(sanitizeHtml(html)).toBe(html);
    });

    it("behoudt een afbeelding met src, alt en afmetingen", () => {
      const result = sanitizeHtml(
        '<img src="https://example.com/image.jpg" alt="Description" width="100" height="100">',
      );
      expect(result).toBe(
        '<img src="https://example.com/image.jpg" alt="Description" width="100" height="100" />',
      );
    });

    it("behoudt alle elementen van de werkbalk van de editor", () => {
      // Elke regel is één knop van de werkbalk; inspringen wordt een blockquote.
      const toolbarElements = [
        "<h2>Header 2</h2>",
        "<h3>Header 3</h3>",
        "<h4>Header 4</h4>",
        "<strong>Bold text</strong>",
        "<em>Italic text</em>",
        '<a href="https://example.com">Link</a>',
        '<img src="https://example.com/image.jpg" alt="Image" />',
        "<ol><li>Ordered list item</li></ol>",
        "<ul><li>Unordered list item</li></ul>",
        "<blockquote>Indented content</blockquote>",
      ];
      const result = sanitizeHtml(toolbarElements.join("\n"));
      for (const element of toolbarElements) {
        expect(result).toContain(element);
      }
    });

    it("verwijdert elementen die de editor niet maakt", () => {
      const result = sanitizeHtml(`
        <h5>Not allowed header</h5>
        <table><tr><td>Table content</td></tr></table>
        <video controls><source src="movie.mp4" type="video/mp4"></video>
        <audio controls><source src="audio.mp3" type="audio/mpeg"></audio>
      `);
      for (const tag of ["<h5>", "<table>", "<video>", "<audio>"]) {
        expect(result).not.toContain(tag);
      }
    });
  });

  describe("links", () => {
    it("laat een link zonder target ongewijzigd", () => {
      const html = '<a href="https://example.com">Link</a>';
      expect(sanitizeHtml(html)).toBe(html);
    });

    // Een link die in een nieuw venster opent, krijgt altijd
    // rel="noopener noreferrer" (tegen reverse tabnabbing).
    it.each([
      { situation: "zonder rel", rel: "" },
      { situation: 'met rel="noopener"', rel: ' rel="noopener"' },
      { situation: 'met rel="external"', rel: ' rel="external"' },
    ])(
      'zet rel="noopener noreferrer" op een link met target $situation',
      ({ rel }) => {
        expect(
          sanitizeHtml(
            `<a href="https://example.com" target="_blank"${rel}>Link</a>`,
          ),
        ).toBe(
          '<a href="https://example.com" target="_blank" rel="noopener noreferrer">Link</a>',
        );
      },
    );
  });

  describe("aanvallen met scripts (XSS)", () => {
    it("verwijdert een script maar behoudt de tekst eromheen", () => {
      expect(
        sanitizeHtml(
          '<p>Safe content</p><script>alert("XSS")</script><p>More content</p>',
        ),
      ).toBe("<p>Safe content</p><p>More content</p>");
    });

    it("verwijdert een onclick maar behoudt het element", () => {
      expect(sanitizeHtml("<p onclick=\"alert('XSS')\">Click me</p>")).toBe(
        "<p>Click me</p>",
      );
    });

    it("verwijdert onerror en onload maar behoudt de afbeelding", () => {
      expect(
        sanitizeHtml(
          '<img src="x" onerror="alert(\'XSS\')" onload="alert(\'XSS2\')">',
        ),
      ).toBe('<img src="x" />');
    });

    // In elke regel mag geen van de woorden in `forbidden` overblijven.
    it.each([
      {
        attack: "javascript:-link",
        html: "<a href=\"javascript:alert('XSS')\">Click me</a>",
        forbidden: ["javascript:", "alert"],
      },
      {
        attack: "data:-link met een script",
        html: "<a href=\"data:text/html,<script>alert('XSS')</script>\">Click me</a>",
        forbidden: ["data:text/html", "script"],
      },
      {
        attack: "javascript: in een stijl",
        html: "<p style=\"background-image: url(javascript:alert('XSS'))\">Text</p>",
        forbidden: ["javascript:", "alert"],
      },
      {
        attack: "CSS-expressie",
        html: "<p style=\"width: expression(alert('XSS'))\">Text</p>",
        forbidden: ["expression", "alert"],
      },
      {
        attack: "object en embed",
        html: '<object data="malicious.swf"></object><embed src="malicious.swf">',
        forbidden: ["object", "embed"],
      },
      {
        attack: "formulier",
        html: '<form><input type="text" name="hack"><button>Submit</button></form>',
        forbidden: ["form", "input", "button"],
      },
      {
        attack: "SVG met onload",
        html: '<svg onload="alert(\'XSS\')"><circle r="50"/></svg>',
        forbidden: ["svg", "onload", "alert"],
      },
      {
        attack: "meta-refresh",
        html: '<meta http-equiv="refresh" content="0;url=javascript:alert(\'XSS\')">',
        forbidden: ["meta", "javascript:"],
      },
      {
        attack: "base-element",
        html: "<base href=\"javascript:alert('XSS')\">",
        forbidden: ["base", "javascript:"],
      },
      {
        attack: "script in een div",
        html: '<div><script>alert("XSS")</script></div>',
        forbidden: ["script", "alert"],
      },
      {
        attack: "onerror met HTML-entiteiten",
        // De entiteiten spellen alert('XSS').
        html: '<img src="x" onerror="&#97;&#108;&#101;&#114;&#116;&#40;&#39;&#88;&#83;&#83;&#39;&#41;">',
        forbidden: ["onerror", "alert"],
      },
    ])("verwijdert een $attack", ({ html, forbidden }) => {
      const result = sanitizeHtml(html);
      for (const word of forbidden) {
        expect(result).not.toContain(word);
      }
    });
  });

  describe("iframes", () => {
    it("behoudt een iframe van Google Maps met zijn attributen", () => {
      const src =
        "https://www.google.com/maps/embed?pb=!4v1789804577588!6m8!1m7!1sGHINSMl0_mS34ThUp_G7Dg";
      const result = sanitizeHtml(
        `<iframe src="${src}" width="600" height="450" style="border:0;" allowfullscreen="" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>`,
      );
      expect(result).toContain(`src="${src}"`);
      expect(result).toContain('width="600"');
      expect(result).toContain('height="450"');
      expect(result).toContain('style="border:0"');
      expect(result).toContain('loading="lazy"');
    });

    it("vult ontbrekende attributen aan met veilige standaardwaarden", () => {
      const result = sanitizeHtml(`<iframe src="${MAPS_EMBED}"></iframe>`);
      expect(result).toContain('width="600"');
      expect(result).toContain('height="450"');
      expect(result).toContain('frameborder="0"');
      expect(result).toContain('loading="lazy"');
      expect(result).toContain('allowfullscreen="true"');
      expect(result).toContain('referrerpolicy="no-referrer-when-downgrade"');
    });

    // Alleen https-adressen die beginnen met een toegestane Google Maps-URL.
    it.each([
      {
        situation: "zonder src",
        html: "<iframe></iframe>",
      },
      {
        situation: "met een javascript:-adres",
        html: "<iframe src=\"javascript:alert('XSS')\"></iframe>",
      },
      {
        situation: "van een ander domein",
        html: '<iframe src="https://evil.example.com/phishing"></iframe>',
      },
      {
        situation: "via http in plaats van https",
        html: '<iframe src="http://www.google.com/maps/embed?pb=123"></iframe>',
      },
      {
        situation: "met de Google-URL alleen ergens in het adres",
        html: '<iframe src="https://evil.example.com/?redirect=https://www.google.com/maps/embed"></iframe>',
      },
    ])("verwijdert een iframe $situation, met zijn adres", ({ html }) => {
      const result = sanitizeHtml(html);
      expect(result).not.toContain("<iframe");
      expect(result).not.toContain("javascript:");
      expect(result).not.toContain("evil.example.com");
    });

    it("verwijdert een onveilige stijl van een toegestane iframe", () => {
      const result = sanitizeHtml(
        `<iframe src="${MAPS_EMBED}" style="background:url(javascript:alert(1))"></iframe>`,
      );
      expect(result).toContain("<iframe");
      expect(result).not.toContain("javascript:");
      expect(result).not.toContain("alert");
    });

    it("verwijdert attributen buiten de veilige lijst, zoals srcdoc en onload", () => {
      const result = sanitizeHtml(
        `<iframe src="${MAPS_EMBED}" srcdoc="<script>alert(1)</script>" onload="alert(2)"></iframe>`,
      );
      expect(result).toContain("<iframe");
      expect(result).not.toContain("srcdoc");
      expect(result).not.toContain("onload");
      expect(result).not.toContain("alert");
    });
  });

  describe("Street View-blok", () => {
    const validAttributes = {
      "data-lat": "52.1833412",
      "data-lng": "6.0548965",
      "data-heading": "49.61",
      "data-pitch": "0",
      "data-fov": "75",
      "data-pano-id": "BjdrQCpk2ioh8cKo77VL8A",
      "data-embed-src":
        "https://www.google.com/maps/embed?pb=!1m0!3m2!1sen!2sus!4v0!6m8!1m7!1sBjdrQCpk2ioh8cKo77VL8A!2m2!1d52.1833412!2d6.0548965!3f49.61!4f0!5f75",
    };

    /** Een Street View-blok zoals de editor het opslaat, met eventueel andere attributen. */
    function streetViewBlock(overrides: Partial<typeof validAttributes> = {}) {
      const attributes = Object.entries({ ...validAttributes, ...overrides })
        .map(([key, value]) => `${key}="${value}"`)
        .join(" ");
      return `<div class="streetview-embed" ${attributes}><img src="data:image/jpeg;base64,abc" alt="Street View voorvertoning" /></div>`;
    }

    it("behoudt een geldig blok met alle gegevens en de voorvertoning", () => {
      const result = sanitizeHtml(streetViewBlock());
      expect(result).toContain('class="streetview-embed"');
      expect(result).toContain('data-lat="52.1833412"');
      expect(result).toContain('data-pano-id="BjdrQCpk2ioh8cKo77VL8A"');
      expect(result).toContain(
        'data-embed-src="https://www.google.com/maps/embed?pb=',
      );
      expect(result).toContain('<img src="data:image/jpeg;base64,abc"');
    });

    it("maakt er een kale span van als een getal geen getal is", () => {
      const result = sanitizeHtml(
        streetViewBlock({ "data-lat": "not-a-number" }),
      );
      expect(result).not.toContain("streetview-embed");
      expect(result).not.toContain("<div");
    });

    it("maakt er een kale span van als het adres geen Google Maps-embed is", () => {
      const result = sanitizeHtml(
        streetViewBlock({ "data-embed-src": "https://evil.example.com/x" }),
      );
      expect(result).not.toContain("streetview-embed");
      expect(result).not.toContain("evil.example.com");
    });

    it("laat van een andere div alleen de class over", () => {
      const result = sanitizeHtml(
        '<div class="something-else" data-lat="1" onclick="alert(1)">text</div>',
      );
      expect(result).toBe('<div class="something-else">text</div>');
    });
  });

  describe("bijzondere invoer", () => {
    it.each([
      { description: "een lege tekst", input: "" },
      { description: "null", input: null },
      { description: "undefined", input: undefined },
      { description: "een getal", input: 123 },
    ])("geeft een lege tekst voor $description", ({ input }) => {
      expect(sanitizeHtml(input as unknown as string)).toBe("");
    });

    it("behoudt de tekst van onjuist geneste HTML", () => {
      const result = sanitizeHtml(
        "<p>Unclosed paragraph<div>Nested div</p></div>",
      );
      expect(result).toContain("Unclosed paragraph");
      expect(result).toContain("Nested div");
    });

    it("behoudt ge-escapete tekens als tekst", () => {
      const result = sanitizeHtml(
        "<p>&lt;script&gt;alert(&quot;safe&quot;)&lt;/script&gt;</p>",
      );
      expect(result).toContain("&lt;script&gt;");
      expect(result).toContain('alert("safe")');
    });
  });
});
