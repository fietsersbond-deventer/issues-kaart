// Formulierregel voor verplichte velden.
import { describe, expect, it } from "vitest";
import { requiredRule } from "../../app/utils/requiredRule";

describe("requiredRule", () => {
  it("meldt een leeg veld", () => {
    expect(requiredRule("")).toBe("Verplicht veld");
  });

  it("keurt een ingevuld veld goed", () => {
    expect(requiredRule("value")).toBe(true);
  });
});
