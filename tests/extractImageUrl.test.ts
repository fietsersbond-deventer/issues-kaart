// Tests voor het vinden van de afbeelding in de beschrijving van een
// onderwerp (extractImageUrl), de URL met versie waaronder die wordt
// geserveerd (getIssueImageUrl) en de URL van een verkleinde versie
// (thumbnailUrl).
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import {
  extractImageUrl,
  getIssueImageUrl,
} from "../server/utils/extractImageUrl";
import { thumbnailUrl } from "../app/utils/thumbnailUrl";

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const FIRST_IMAGE = "data:image/png;base64,first";
const SECOND_IMAGE = "data:image/png;base64,second";

/** De versie is de SHA-256-hash van de data-URL van de afbeelding. */
const versionOf = (dataUrl: string) =>
  createHash("sha256").update(dataUrl).digest("hex");

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("extractImageUrl", () => {
  // Elke tabelregel bevat één img-tag met een data-URL in een andere schrijfwijze.
  it.each([
    {
      variant: "dubbele aanhalingstekens",
      html: '<p>Tekst</p><img src="data:image/png;base64,iVBORw0KGgo=" alt="test"><p>Meer</p>',
      expected: "data:image/png;base64,iVBORw0KGgo=",
    },
    {
      variant: "enkele aanhalingstekens",
      html: "<p>Tekst</p><img src='data:image/jpeg;base64,/9j/4AAQ' alt='test'><p>Meer</p>",
      expected: "data:image/jpeg;base64,/9j/4AAQ",
    },
    {
      variant: "andere attributen vóór src",
      html: '<img class="my-class" id="img-1" src="data:image/gif;base64,R0lGOD" alt="test">',
      expected: "data:image/gif;base64,R0lGOD",
    },
    {
      variant: "hoofdletters",
      html: '<IMG SRC="data:image/png;base64,test" ALT="test">',
      expected: "data:image/png;base64,test",
    },
  ])("vindt de data-URL bij $variant", ({ html, expected }) => {
    expect(extractImageUrl(html)).toBe(expected);
  });

  it("geeft de eerste van meerdere afbeeldingen", () => {
    expect(
      extractImageUrl(`<img src="${FIRST_IMAGE}"><img src="${SECOND_IMAGE}">`),
    ).toBe(FIRST_IMAGE);
  });

  it("negeert afbeeldingen met een gewone URL in plaats van een data-URL", () => {
    expect(
      extractImageUrl('<img src="https://example.com/image.jpg" alt="test">'),
    ).toBeNull();
  });

  it.each([
    { description: null },
    { description: undefined },
    { description: "" },
    { description: "<p>Tekst zonder afbeelding</p>" },
  ])("geeft null voor $description", ({ description }) => {
    expect(extractImageUrl(description)).toBeNull();
  });
});

describe("getIssueImageUrl", () => {
  const expectedUrl = `/api/issues/7/image?v=${versionOf(FIRST_IMAGE)}`;

  it("geeft de image-URL van het onderwerp met de hash van de afbeelding als versie", () => {
    expect(getIssueImageUrl(7, `<img src="${FIRST_IMAGE}">`)).toBe(expectedUrl);
  });

  it("houdt dezelfde versie als alleen de tekst of latere afbeeldingen veranderen", () => {
    const description = `<p>Nieuwe tekst</p><img alt="nieuw" src='${FIRST_IMAGE}'><img src="${SECOND_IMAGE}">`;
    expect(getIssueImageUrl(7, description)).toBe(expectedUrl);
  });

  it("krijgt een andere versie als de afbeelding verandert", () => {
    expect(getIssueImageUrl(7, `<img src="${SECOND_IMAGE}">`)).not.toBe(
      expectedUrl,
    );
  });

  it("gebruikt het nummer van het onderwerp in de URL", () => {
    expect(getIssueImageUrl(8, `<img src="${FIRST_IMAGE}">`)).toBe(
      `/api/issues/8/image?v=${versionOf(FIRST_IMAGE)}`,
    );
  });

  it.each([
    { description: null },
    { description: undefined },
    { description: "" },
    { description: "<p>Geen afbeelding</p>" },
  ])("geeft null zonder afbeelding: $description", ({ description }) => {
    expect(getIssueImageUrl(7, description)).toBeNull();
  });
});

describe("thumbnailUrl", () => {
  it("vraagt standaard een versie van 300 bij 300", () => {
    expect(thumbnailUrl("/api/issues/1/image")).toBe(
      "/api/issues/1/image?width=300&height=300",
    );
  });

  it("voegt de grootte toe aan een bestaande query", () => {
    expect(thumbnailUrl("/api/issues/1/image?v=abc", 100)).toBe(
      "/api/issues/1/image?v=abc&width=100&height=100",
    );
  });
});
