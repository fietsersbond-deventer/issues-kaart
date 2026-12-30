// @vitest-environment jsdom
//
// Een onderwerp bewerken vanuit de lijst (IssueEditDialog).
// Opzet: helpers/listPage.
import { describe, expect, it } from "vitest";
import { flushPromises } from "@vue/test-utils";
import {
  setupListPage,
  parking,
  showError,
  lockedBy,
  heldLocks,
  issuesMethods,
  mountList,
  hasButton,
  clickButton,
} from "../../helpers/listPage";

setupListPage();

describe("lijst: bewerken", () => {
  it("houdt het bewerkslot vast zolang de editor open is", async () => {
    await mountList();
    await clickButton("Parking bewerken");
    expect(heldLocks.has(parking.id)).toBe(true);
  });

  it("geeft het bewerkslot vrij als de editor sluit", async () => {
    await mountList();
    await clickButton("Parking bewerken");
    await clickButton("Close editor");
    expect(heldLocks.has(parking.id)).toBe(false);
  });

  it("meldt een fout als het onderwerp niet geladen kan worden", async () => {
    issuesMethods.get.mockRejectedValue(new Error("Network error"));
    await mountList();
    await clickButton("Parking bewerken");
    expect(showError).toHaveBeenCalledWith(
      "Onderwerp kon niet worden geladen om te bewerken",
    );
  });

  it("sluit de editor als iemand anders het onderwerp neemt terwijl het laadt", async () => {
    issuesMethods.get.mockImplementation(async (id: number) => {
      lockedBy.set(id, "Other User");
      return { id, slug: "parking", title: "Parking", description: "" };
    });
    await mountList();
    await clickButton("Parking bewerken");
    expect(showError).toHaveBeenCalledWith(
      "Onderwerp wordt door iemand anders bewerkt",
    );
    expect(hasButton("Close editor")).toBe(false);
  });

  it("houdt de editor open als het laden van een eerder gekozen onderwerp mislukt", async () => {
    const earlier = Promise.withResolvers();
    issuesMethods.get.mockReturnValueOnce(earlier.promise);
    await mountList();
    await clickButton("Safe crossing bewerken");
    await clickButton("Parking bewerken");
    earlier.reject(new Error("Network error"));
    await flushPromises();
    expect(hasButton("Close editor")).toBe(true);
    expect(heldLocks.has(parking.id)).toBe(true);
    expect(showError).not.toHaveBeenCalled();
  });
});
