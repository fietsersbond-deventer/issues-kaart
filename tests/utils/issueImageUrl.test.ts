// De URL met versie waaronder de afbeelding van een onderwerp wordt geserveerd.
import { describe, it, expect } from "vitest";
import { getIssueImageUrl } from "../../server/utils/issueImageUrl";

/** Een foto-adres eindigt op een SHA-256-hash: 64 hexadecimale tekens. */
const FIRST_HASH = "a".repeat(64);

const SECOND_HASH = "b".repeat(64);

const FIRST_IMAGE = `/api/images/${FIRST_HASH}`;

const SECOND_IMAGE = `/api/images/${SECOND_HASH}`;

describe("getIssueImageUrl", () => {
  const expectedUrl = `/api/issues/7/image?v=${FIRST_HASH}`;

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
      `/api/issues/8/image?v=${FIRST_HASH}`,
    );
  });

  it.each([
    { description: null },
    { description: undefined },
    { description: "" },
    { description: "<p>Geen afbeelding</p>" },
    { description: '<img src="https://example.com/image.jpg">' },
  ])(
    "geeft null zonder opgeslagen afbeelding: $description",
    ({ description }) => {
      expect(getIssueImageUrl(7, description)).toBeNull();
    },
  );
});
