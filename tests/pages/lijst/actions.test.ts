// @vitest-environment jsdom
//
// De knoppen bij elk onderwerp in de tabel (IssueSearchTable).
// Opzet: helpers/listPage.
import { beforeEach, describe, expect, it } from "vitest";
import { flushPromises } from "@vue/test-utils";
import {
  context,
  setupListPage,
  crossing,
  isConnected,
  lockedBy,
  mountList,
  hasButton,
  clickButton,
} from "../../helpers/listPage";

setupListPage();

describe("lijst: acties per onderwerp", () => {
  beforeEach(() => {
    lockedBy.set(crossing.id, "Test User");
  });

  /** De knoppen in de actiekolom van een onderwerp, op volgorde. */
  function actionCells(label: string) {
    return [
      ...context.wrapper.get(`button[aria-label="${label}"]`).element
        .parentElement!.children,
    ];
  }

  it("toont een slotje met de naam van wie het onderwerp bewerkt", async () => {
    await mountList();
    expect(
      context.wrapper
        .get('button[aria-label="Safe crossing bewerkt door Test User"]')
        .text(),
    ).toContain("mdi-lock-outline");
  });

  it("verbergt bewerken en verwijderen als iemand anders het onderwerp bewerkt", async () => {
    await mountList();
    expect(hasButton("Safe crossing bewerken")).toBe(false);
    expect(hasButton("Safe crossing verwijderen")).toBe(false);
  });

  it("toont bewerken en verwijderen bij een onderwerp dat niemand bewerkt", async () => {
    await mountList();
    expect(hasButton("Parking bewerken")).toBe(true);
    expect(hasButton("Parking verwijderen")).toBe(true);
  });

  it("houdt de knoppen uitgelijnd door een lege plek in te voegen als bewerken niet kan", async () => {
    await mountList();
    const locked = actionCells("Safe crossing bewerkt door Test User");
    // Slotje, lege plek, informatie, opmerkingen.
    expect(locked).toHaveLength(4);
    expect(locked[1]!.getAttribute("aria-hidden")).toBe("true");
    // De informatieknop staat bij elk onderwerp in de derde kolom.
    expect(locked[2]!.getAttribute("aria-label")).toBe(
      "Informatie over Safe crossing",
    );
    expect(actionCells("Parking bewerken")[2]!.getAttribute("aria-label")).toBe(
      "Informatie over Parking",
    );
  });

  it("toont bij elk onderwerp een knop voor opmerkingen", async () => {
    await mountList();
    expect(hasButton("Opmerkingen bij Safe crossing")).toBe(true);
    expect(hasButton("Opmerkingen bij Parking")).toBe(true);
  });

  it("opent de opmerkingen van het gekozen onderwerp", async () => {
    await mountList();
    expect(context.wrapper.find(".issue-comments-stub").exists()).toBe(false);
    await clickButton("Opmerkingen bij Safe crossing");
    expect(context.wrapper.get(".issue-comments-stub").text()).toBe(
      "Comments for 1",
    );
  });

  describe("zonder verbinding", () => {
    beforeEach(async () => {
      await mountList();
      isConnected.value = false;
      await flushPromises();
    });

    it("toont een uitgeschakelde knop die zegt dat de verbinding weg is", async () => {
      const offline = context.wrapper.get(
        'button[aria-label="Parking: verbinding verbroken"]',
      );
      expect(offline.attributes("disabled")).toBeDefined();
      expect(offline.text()).toContain("mdi-wifi-off");
    });

    it("toont de verbroken verbinding in plaats van het slotje", () => {
      expect(hasButton("Safe crossing: verbinding verbroken")).toBe(true);
      expect(hasButton("Safe crossing bewerkt door Test User")).toBe(false);
    });

    it("verbergt bewerken en verwijderen, maar houdt informatie beschikbaar", () => {
      expect(hasButton("Parking bewerken")).toBe(false);
      expect(hasButton("Parking verwijderen")).toBe(false);
      expect(hasButton("Informatie over Parking")).toBe(true);
    });

    it("toont de knoppen weer zodra de verbinding terug is", async () => {
      isConnected.value = true;
      await flushPromises();
      expect(hasButton("Safe crossing bewerkt door Test User")).toBe(true);
      expect(hasButton("Parking bewerken")).toBe(true);
    });
  });
});
