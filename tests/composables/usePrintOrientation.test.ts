// @vitest-environment jsdom
//
// Staand of liggend printen.
// Opzet: helpers/stateComposables.
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { usePrintOrientation } from "../../app/composables/usePrintOrientation";
import {
  setupStateComposables,
  mountComposable,
} from "../helpers/stateComposables";

setupStateComposables();

describe("printrichting", () => {
  const STORAGE_KEY = "print-orientation";

  beforeEach(() => localStorage.clear());

  it("is standaard liggend", async () => {
    const { value: print } = await mountComposable(usePrintOrientation);
    expect(print.orientation.value).toBe("landscape");
  });

  it("bewaart de gekozen richting in localStorage", async () => {
    const { value: print } = await mountComposable(usePrintOrientation);
    print.orientation.value = "portrait";
    await nextTick();
    expect(localStorage.getItem(STORAGE_KEY)).toBe("portrait");
  });

  it("valt terug op liggend bij een onbekende opgeslagen waarde", async () => {
    localStorage.setItem(STORAGE_KEY, "sideways");
    const { value: print } = await mountComposable(usePrintOrientation);
    expect(print.orientation.value).toBe("landscape");
  });
});
