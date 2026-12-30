// De queryopmaak van de router.
import { describe, expect, it } from "vitest";
import router from "../app/router.options";

describe("query in de URL", () => {
  it("laat + als scheidingsteken tussen tags leesbaar en codeert andere tekens", () => {
    expect(router.stringifyQuery({ tag: "bike+safe", search: "A&B" })).toBe(
      "tag=bike+safe&search=A%26B",
    );
  });
});
