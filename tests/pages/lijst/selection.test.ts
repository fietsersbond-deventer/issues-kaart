// @vitest-environment jsdom
//
// Onderwerpen selecteren, afdrukken en verwijderen (IssueSelectionBar en
// IssueBulkDeleteDialog).
// Opzet: helpers/listPage.
import { beforeEach, describe, expect, it } from "vitest";
import { flushPromises } from "@vue/test-utils";
import IssueSelectionBar from "../../../app/components/issue/IssueSelectionBar.vue";
import {
  context,
  setupListPage,
  TOTAL_RESULTS,
  navigateTo,
  showError,
  loggedIn,
  lockedBy,
  issuesMethods,
  fetchIds,
  mountList,
  table,
  buttonWithText,
  setRouteQuery,
  emitFromTable,
  bulkDeleteDialog,
  confirmButton,
} from "../../helpers/listPage";

setupListPage();

describe("lijst: onderwerpen selecteren", () => {
  /** De knop van de lijst zelf waarmee selecteren begint. */
  function startButton() {
    return context.wrapper.find('button[aria-label="Selecteren"]');
  }

  async function startSelecting() {
    await startButton().trigger("click");
    await flushPromises();
  }

  async function select(ids: number[]) {
    await emitFromTable("update:modelValue", ids);
  }

  function selectedIds() {
    return table().props("modelValue");
  }

  describe("voordat het selecteren begint", () => {
    it("toont de tabel zonder vinkjes en zonder selectiebalk", async () => {
      await mountList();
      expect(table().props("showSelect")).toBe(false);
      expect(context.wrapper.findComponent(IssueSelectionBar).exists()).toBe(
        false,
      );
    });

    it("toont de knop Selecteren aan een ingelogde gebruiker", async () => {
      await mountList();
      expect(startButton().exists()).toBe(true);
    });

    it("toont de knop Selecteren niet als de gebruiker niet is ingelogd", async () => {
      loggedIn.value = false;
      await mountList();
      expect(startButton().exists()).toBe(false);
    });

    it("linkt de titels naar het onderwerp", async () => {
      await mountList();
      expect(context.wrapper.find("a").exists()).toBe(true);
    });
  });

  describe("tijdens het selecteren", () => {
    beforeEach(async () => {
      lockedBy.set(7, "Other User");
      await mountList();
      await startSelecting();
    });

    it("toont vinkjes en vervangt de knop Selecteren door de selectiebalk", () => {
      expect(table().props("showSelect")).toBe(true);
      expect(startButton().exists()).toBe(false);
      expect(context.wrapper.findComponent(IssueSelectionBar).exists()).toBe(
        true,
      );
    });

    it("toont geen links en geen actiekolom, zodat een klik op een rij selecteert", () => {
      expect(context.wrapper.find("a").exists()).toBe(false);
      expect(
        table()
          .props("headers")
          .map((h: { value: string }) => h.value),
      ).not.toContain("actions");
    });

    it("kan niet afdrukken zolang er niets is geselecteerd", () => {
      expect(buttonWithText("Afdrukken").attributes("disabled")).toBeDefined();
    });

    it("selecteert een onderwerp bij een klik op de rij in plaats van het te openen", async () => {
      await emitFromTable("click:row", new Event("click"), { item: { id: 2 } });
      expect(navigateTo).not.toHaveBeenCalled();
      expect(selectedIds()).toEqual([2]);
    });

    it("bewaart de selectie bij het wisselen van pagina", async () => {
      await select([2, 1]);
      await setRouteQuery({ page: "2" });
      expect(context.wrapper.text()).toContain("2 geselecteerd");
    });

    it("voegt alle resultaten van de zoekvraag toe aan de selectie", async () => {
      fetchIds.mockResolvedValue({ ids: [1, 2, 7] });
      await select([2, 1]);
      await setRouteQuery({ s: "fiets", cat: "1" });
      await buttonWithText(
        `Alle ${TOTAL_RESULTS} resultaten selecteren`,
      ).trigger("click");
      await flushPromises();
      expect(fetchIds).toHaveBeenCalledWith("/api/issues/search", {
        query: { idsOnly: "1", search: "fiets", cat: "1" },
      });
      expect(selectedIds()).toEqual([2, 1, 7]);
    });

    it("meldt een fout als alle resultaten niet geselecteerd kunnen worden", async () => {
      fetchIds.mockRejectedValue(new Error("offline"));
      await buttonWithText("resultaten selecteren").trigger("click");
      await flushPromises();
      expect(showError).toHaveBeenCalledWith(
        "Resultaten konden niet worden geselecteerd",
      );
    });

    it("gaat naar de afdrukpagina met de knop Afdrukken", async () => {
      await select([2]);
      await buttonWithText("Afdrukken").trigger("click");
      expect(navigateTo).toHaveBeenCalledWith("/lijst/afdrukken");
    });

    it("wist de selectie met Selectie wissen", async () => {
      await select([2, 1]);
      await buttonWithText("Selectie wissen").trigger("click");
      await flushPromises();
      expect(context.wrapper.text()).toContain("0 geselecteerd");
    });

    it("stopt met Annuleren met selecteren en vergeet de selectie", async () => {
      await select([1]);
      await buttonWithText("Annuleren").trigger("click");
      await flushPromises();
      expect(table().props("showSelect")).toBe(false);
      expect(selectedIds()).toEqual([]);
    });

    it("stopt met selecteren als de gebruiker uitlogt", async () => {
      loggedIn.value = false;
      await flushPromises();
      expect(table().props("showSelect")).toBe(false);
      expect(startButton().exists()).toBe(false);
    });

    describe("de selectie verwijderen", () => {
      /** Selecteert 2, 1 en 7 (dat iemand anders bewerkt) en opent de dialoog. */
      async function openBulkDelete() {
        await select([2, 1, 7]);
        await buttonWithText("Verwijderen").trigger("click");
        await flushPromises();
      }

      async function confirmBulkDelete() {
        await confirmButton(bulkDeleteDialog()).trigger("click");
        await flushPromises();
      }

      it("slaat onderwerpen over die iemand anders bewerkt", async () => {
        await openBulkDelete();
        expect(bulkDeleteDialog().props("open")).toBe(true);
        expect(bulkDeleteDialog().text()).toContain("2 onderwerpen wilt");
        expect(bulkDeleteDialog().text()).toContain("1 onderwerp wordt");
      });

      it("verwijdert de andere onderwerpen en sluit de dialoog", async () => {
        issuesMethods.removeMany.mockResolvedValue({ ids: [2] });
        await openBulkDelete();
        await confirmBulkDelete();
        expect(issuesMethods.removeMany).toHaveBeenCalledWith([2, 1]);
        expect(bulkDeleteDialog().props("open")).toBe(false);
      });

      it("houdt het overgeslagen onderwerp geselecteerd", async () => {
        await openBulkDelete();
        await confirmBulkDelete();
        expect(selectedIds()).toEqual([7]);
      });

      it("meldt een fout als verwijderen mislukt en laat de dialoog open", async () => {
        issuesMethods.removeMany.mockRejectedValue(new Error("offline"));
        await openBulkDelete();
        await confirmBulkDelete();
        expect(showError).toHaveBeenCalledWith(
          "Onderwerpen konden niet worden verwijderd",
        );
        expect(bulkDeleteDialog().props("open")).toBe(true);
      });
    });
  });
});
