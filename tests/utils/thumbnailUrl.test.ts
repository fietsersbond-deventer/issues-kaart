// De URL van een verkleinde versie van een afbeelding.
import { describe, it, expect } from "vitest";
import { thumbnailUrl } from "../../app/utils/thumbnailUrl";

describe("thumbnailUrl", () => {
  it("vraagt standaard een versie van 300 bij 300", () => {
    expect(thumbnailUrl("/api/issues/1/image")).toBe(
      "/api/issues/1/image?width=300&height=300",
    );
  });

  it("voegt de grootte toe aan een bestaande query", () => {
    expect(thumbnailUrl("/api/issues/1/image?v=abc")).toBe(
      "/api/issues/1/image?v=abc&width=300&height=300",
    );
  });
});
