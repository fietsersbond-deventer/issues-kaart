// @vitest-environment jsdom
//
// Meldingen in de snackbar.
// De module roept bij het laden al Vue- of Pinia-functies aan en wordt daarom
// pas na vueGlobals geïmporteerd.
// Opzet: helpers/stateComposables.
import { describe, expect, it } from "vitest";
import { setupStateComposables } from "../helpers/stateComposables";

setupStateComposables();

describe("snackbar", () => {
  /** Een melding met timeout -1 blijft staan tot hij wordt gesloten. */
  const PERSISTENT = -1;
  const DEFAULT_TIMEOUT = 4000;

  async function snackbars() {
    const { useSnackbar } = await import("../../app/composables/useSnackbar");
    const sender = useSnackbar();
    // De toestand is gedeeld; begin elke test met een verborgen, kleurloze melding.
    sender.snackbar.value = { show: false, text: "" };
    return { sender, receiver: useSnackbar() };
  }

  it("toont een melding aan alle gebruikers van de snackbar, groen en tijdelijk", async () => {
    const { sender, receiver } = await snackbars();
    sender.showMessage("Saved");
    expect(receiver.snackbar.value).toEqual({
      show: true,
      text: "Saved",
      color: "success",
      timeout: DEFAULT_TIMEOUT,
    });
  });

  it("laat een blijvende melding staan", async () => {
    const { sender, receiver } = await snackbars();
    sender.showPersistent("Offline");
    expect(receiver.snackbar.value.timeout).toBe(PERSISTENT);
  });

  it("verbergt de melding", async () => {
    const { sender, receiver } = await snackbars();
    sender.showMessage("Saved");
    sender.hide();
    expect(receiver.snackbar.value.show).toBe(false);
  });

  // Elke soort melding heeft een eigen kleur.
  it.each([
    { action: "showSuccess", color: "success" },
    { action: "showError", color: "error" },
  ] as const)(
    "$action toont een melding in de kleur $color",
    async ({ action, color }) => {
      const { sender, receiver } = await snackbars();
      sender[action]("Tekst");
      expect(receiver.snackbar.value.color).toBe(color);
    },
  );
});
