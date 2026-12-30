// @vitest-environment jsdom
//
// Een onderwerp verwijderen vanuit de lijst (IssueDeleteDialog).
// Opzet: helpers/listPage.
import { describe, expect, it } from "vitest";
import { flushPromises } from "@vue/test-utils";
import {
  setupListPage,
  parking,
  refreshList,
  showError,
  isConnected,
  issuesMethods,
  mountList,
  clickButton,
  singleDeleteDialog,
  confirmButton,
} from "../../helpers/listPage";

setupListPage();

describe("lijst: verwijderen", () => {
  async function deleteParking() {
    await clickButton("Parking verwijderen");
    await confirmButton(singleDeleteDialog()).trigger("click");
    await flushPromises();
  }

  it("verwijdert het onderwerp na bevestigen en ververst de lijst", async () => {
    await mountList();
    await deleteParking();
    expect(issuesMethods.remove).toHaveBeenCalledWith(parking.id);
    expect(refreshList).toHaveBeenCalled();
  });

  it("meldt een fout als verwijderen mislukt", async () => {
    issuesMethods.remove.mockRejectedValue(new Error("Network error"));
    await mountList();
    await deleteParking();
    expect(showError).toHaveBeenCalledWith(
      "Onderwerp kon niet worden verwijderd",
    );
  });

  it("schakelt bevestigen uit zolang de verbinding weg is", async () => {
    await mountList();
    await clickButton("Parking verwijderen");
    isConnected.value = false;
    await flushPromises();
    expect(
      confirmButton(singleDeleteDialog()).attributes("disabled"),
    ).toBeDefined();
  });

  it("maakt bevestigen weer mogelijk als de verbinding terug is", async () => {
    await mountList();
    await clickButton("Parking verwijderen");
    isConnected.value = false;
    await flushPromises();
    isConnected.value = true;
    await flushPromises();
    expect(
      confirmButton(singleDeleteDialog()).attributes("disabled"),
    ).toBeUndefined();
  });
});
