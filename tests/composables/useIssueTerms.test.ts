// @vitest-environment jsdom
//
// Het woord dat de afdeling voor een onderwerp gebruikt.
// Opzet: helpers/apiComposables.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCachedTexts } from "../../app/composables/useTexts";
import { useIssueTerms } from "../../app/composables/useIssueTerms";
import { setupApiComposables, data } from "../helpers/apiComposables";

setupApiComposables();

// useIssueTerms leest de echte useCachedTexts; useNuxtData geeft de teksten
// uit `data`, zoals app.vue ze in de cache zet.
describe("woord voor een onderwerp", () => {
  beforeEach(() => {
    vi.stubGlobal("useNuxtData", () => ({ data }));
    vi.stubGlobal("useCachedTexts", useCachedTexts);
  });

  /** Zet issue.singular en issue.plural in de tekstcache. */
  function setTerms(singular: string, plural: string) {
    data.value = [
      { key: "issue.singular", text: singular, text_type: "plain" },
      { key: "issue.plural", text: plural, text_type: "plain" },
    ];
  }

  it("gebruikt de woorden uit de teksttabel", () => {
    setTerms("knelpunt", "knelpunten");

    const { singular, plural } = useIssueTerms();

    expect([singular.value, plural.value]).toEqual(["knelpunt", "knelpunten"]);
  });

  it("geeft de woorden ook met een hoofdletter, voor het begin van een zin", () => {
    setTerms("aandachtspunt", "aandachtspunten");

    const { capitalSingular, capitalPlural } = useIssueTerms();

    expect([capitalSingular.value, capitalPlural.value]).toEqual([
      "Aandachtspunt",
      "Aandachtspunten",
    ]);
  });

  it("zet een woord met hoofdletter midden in een zin in kleine letters", () => {
    setTerms("Knelpunt", "Knelpunten");

    expect(useIssueTerms().singular.value).toBe("knelpunt");
  });

  it("valt terug op onderwerp zolang de teksten niet geladen zijn", () => {
    data.value = null;

    const { singular, plural } = useIssueTerms();

    expect([singular.value, plural.value]).toEqual([
      "onderwerp",
      "onderwerpen",
    ]);
  });

  it("valt terug op onderwerp als het woord leeg is gemaakt", () => {
    setTerms("  ", "");

    const { singular, plural } = useIssueTerms();

    expect([singular.value, plural.value]).toEqual([
      "onderwerp",
      "onderwerpen",
    ]);
  });
});
