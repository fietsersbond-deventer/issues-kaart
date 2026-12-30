// Typecontroles voor onderwerpen.
import { describe, expect, it } from "vitest";
import { isExistingIssue, isNewIssue } from "../../shared/types/Issue";

describe("isExistingIssue en isNewIssue", () => {
  const draft = { title: "Draft", description: "", tags: [] };

  it("ziet een onderwerp met id als bestaand", () => {
    expect(isExistingIssue({ id: 1 })).toBe(true);
  });

  it("ziet null niet als bestaand onderwerp", () => {
    expect(isExistingIssue(null)).toBe(false);
  });

  it("ziet een onderwerp zonder id als nieuw", () => {
    expect(isNewIssue(draft)).toBe(true);
  });
});
