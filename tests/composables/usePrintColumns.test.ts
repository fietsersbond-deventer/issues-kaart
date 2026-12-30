// @vitest-environment jsdom
//
// Gekozen kolommen voor het printen.
// Opzet: helpers/stateComposables.
import { beforeEach, describe, expect, it } from "vitest";
import { usePrintColumns } from "../../app/composables/usePrintColumns";
import {
  setupStateComposables,
  mountComposable,
} from "../helpers/stateComposables";

setupStateComposables();

describe("printkolommen", () => {
  const STORAGE_KEY = "print-columns";

  beforeEach(() => localStorage.clear());

  it("zijn standaard foto, titel en QR-code", async () => {
    const { value: print } = await mountComposable(usePrintColumns);
    expect(print.columns.value).toEqual(["image", "title", "qr"]);
  });

  it("staan altijd in printvolgorde, ongeacht de volgorde van kiezen", async () => {
    const { value: print } = await mountComposable(usePrintColumns);
    print.columns.value = ["notes", "id", "title"];
    expect(print.columns.value).toEqual(["id", "title", "notes"]);
  });

  it("isVisible zegt of een kolom geprint wordt", async () => {
    const { value: print } = await mountComposable(usePrintColumns);
    print.columns.value = ["notes"];
    expect(print.isVisible("notes")).toBe(true);
    expect(print.isVisible("image")).toBe(false);
  });

  it("worden gelezen uit localStorage, zonder onbekende kolommen", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(["map", "unknown"]));
    const { value: print } = await mountComposable(usePrintColumns);
    expect(print.columns.value).toEqual(["map"]);
  });

  it("zetten de oude kolom categorie en tags om naar beide keuzes", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(["categories", "qr"]));
    const { value: print } = await mountComposable(usePrintColumns);
    expect(print.columns.value).toEqual(["category", "tags", "qr"]);
  });
});
