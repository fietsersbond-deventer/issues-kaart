// @vitest-environment jsdom
//
// Teksten van de site ophalen en opslaan.
// Opzet: helpers/apiComposables.
import { beforeEach, describe, expect, it } from "vitest";
import { useAdminTexts, useTexts } from "../../app/composables/useTexts";
import {
  setupApiComposables,
  data,
  refresh,
  fetch,
} from "../helpers/apiComposables";

setupApiComposables();

describe("teksten", () => {
  beforeEach(() => {
    data.value = [{ key: "intro", text: "Hello", text_type: "plain" }];
  });

  it("zoekt een tekst op sleutel", () => {
    expect(useTexts().getText("intro")).toMatchObject({ text: "Hello" });
  });

  it("geeft niets voor een onbekende sleutel", () => {
    expect(useTexts().getText("missing")).toBeUndefined();
  });

  it("slaat een tekst op en laadt daarna de teksten opnieuw", async () => {
    await useTexts().updateText("intro", "Updated");
    expect(fetch).toHaveBeenLastCalledWith("/api/texts/intro", {
      method: "PATCH",
      body: { text: "Updated" },
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("laadt de teksten niet opnieuw als opslaan mislukt", async () => {
    fetch.mockRejectedValueOnce(new Error("save failed"));
    await expect(useTexts().updateText("intro", "Lost")).rejects.toThrow(
      "save failed",
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("useAdminTexts geeft de geladen beheerteksten terug", () => {
    expect(useAdminTexts()).toMatchObject({ data, refresh });
  });
});
