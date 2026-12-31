// @vitest-environment jsdom
//
// Onderwerpen selecteren, wijzigen, afdrukken en verwijderen (IssueSelectionBar,
// IssueBulkEditDialog en IssueBulkDeleteDialog).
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
  bulkEditDialog,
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

    describe("de selectie wijzigen", () => {
      /** Selecteert 2, 1 en 7 (dat iemand anders bewerkt) en opent de dialoog. */
      async function openBulkEdit() {
        await select([2, 1, 7]);
        await buttonWithText("Wijzigen").trigger("click");
        await flushPromises();
      }

      function categorySelect() {
        return bulkEditDialog().getComponent({ name: "CategorySelect" });
      }

      function tagSelect(label: string) {
        return bulkEditDialog()
          .findAllComponents({ name: "TagSelect" })
          .find((select) => select.props("label") === label)!;
      }

      async function choose(
        field: ReturnType<typeof categorySelect>,
        value: unknown,
      ) {
        field.vm.$emit("update:modelValue", value);
        await flushPromises();
      }

      function dialogButton(text: string) {
        return bulkEditDialog()
          .findAll("button")
          .find((button) => button.text().includes(text))!;
      }

      async function click(text: string) {
        await dialogButton(text).trigger("click");
        await flushPromises();
      }

      /** De cellen van elke rij in de samenvatting. */
      function summaryRows() {
        return bulkEditDialog()
          .findAll("tbody tr")
          .map((row) => row.findAll("td").map((cell) => cell.text()));
      }

      it("toont eerst wat er verandert, zonder iets te wijzigen", async () => {
        await openBulkEdit();
        expect(bulkEditDialog().text()).toContain("2 onderwerpen wijzigen");
        await choose(categorySelect(), 1);
        await choose(tagSelect("Tags verwijderen"), ["import"]);
        await click("Volgende");

        expect(summaryRows()).toEqual([
          ["Routes", "ongewijzigd", "1"],
          ["Geen categorie", "Routes", "1"],
          [expect.anything(), "verwijderen", "1"],
        ]);
        expect(bulkEditDialog().text()).toContain("1 onderwerp wordt");
        expect(bulkEditDialog().text()).toContain("niet ongedaan maken");
        expect(issuesMethods.updateMany).not.toHaveBeenCalled();
      });

      it("wijzigt na bevestigen alleen onderwerpen waaraan iets verandert", async () => {
        await openBulkEdit();
        await choose(categorySelect(), 1);
        await click("Volgende");
        await click("1 onderwerp wijzigen");

        // Onderwerp 1 heeft de categorie al; 7 bewerkt iemand anders.
        expect(issuesMethods.updateMany).toHaveBeenCalledWith([2], {
          category_id: 1,
          addTags: [],
          removeTags: [],
        });
        expect(bulkEditDialog().props("open")).toBe(false);
        expect(selectedIds()).toEqual([2, 1, 7]);
      });

      it("stuurt geen categorie mee als die leeg blijft", async () => {
        await openBulkEdit();
        await choose(tagSelect("Tags toevoegen"), ["new"]);
        await click("Volgende");
        await click("2 onderwerpen wijzigen");
        expect(issuesMethods.updateMany).toHaveBeenCalledWith([1, 2], {
          category_id: undefined,
          addTags: ["new"],
          removeTags: [],
        });
      });

      it("kan pas verder als er iets is ingevuld", async () => {
        await openBulkEdit();
        expect(dialogButton("Volgende").attributes("disabled")).toBeDefined();
        await choose(categorySelect(), 1);
        expect(dialogButton("Volgende").attributes("disabled")).toBeUndefined();
      });

      it("kan niet wijzigen als alles al zo is ingesteld", async () => {
        await openBulkEdit();
        await choose(tagSelect("Tags toevoegen"), ["bike"]);
        await click("Volgende");
        expect(bulkEditDialog().text()).toContain("Er verandert niets");
        expect(dialogButton("wijzigen").attributes("disabled")).toBeDefined();
      });

      it("kan niet wijzigen als een onderwerp te veel tags krijgt", async () => {
        const tenTags = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
        issuesMethods.getCategoriesAndTags.mockResolvedValue([
          { id: 1, category_id: 1, tags: tenTags },
          { id: 2, category_id: 1, tags: [] },
        ]);
        await openBulkEdit();
        await choose(tagSelect("Tags toevoegen"), ["new"]);
        await click("Volgende");
        expect(bulkEditDialog().text()).toContain(
          "1 onderwerp krijgt zo meer dan 10 tags",
        );
        expect(dialogButton("wijzigen").attributes("disabled")).toBeDefined();
      });

      it("gaat met Terug naar de velden, die ingevuld blijven", async () => {
        await openBulkEdit();
        await choose(categorySelect(), 1);
        await click("Volgende");
        await click("Terug");
        expect(categorySelect().props("modelValue")).toBe(1);
      });

      it("begint na annuleren weer met lege velden", async () => {
        await openBulkEdit();
        await choose(categorySelect(), 1);
        await choose(tagSelect("Tags toevoegen"), ["bike"]);
        await click("Annuleren");
        await openBulkEdit();
        expect(categorySelect().props("modelValue")).toBeNull();
        expect(tagSelect("Tags toevoegen").props("modelValue")).toEqual([]);
      });

      it("blijft bij de velden als de huidige gegevens niet laden", async () => {
        issuesMethods.getCategoriesAndTags.mockRejectedValue(
          new Error("offline"),
        );
        await openBulkEdit();
        await choose(categorySelect(), 1);
        await click("Volgende");
        expect(showError).toHaveBeenCalledWith(
          "De huidige categorieën en tags konden niet worden opgehaald",
        );
        expect(categorySelect().exists()).toBe(true);
      });

      it.each([
        {
          failure: "de uitleg van de server bij te veel tags",
          error: { statusCode: 422, data: { message: "Te veel tags" } },
          message: "Te veel tags",
        },
        {
          failure: "een algemene fout als de server onbereikbaar is",
          error: new Error("offline"),
          message: "Onderwerpen konden niet worden gewijzigd",
        },
      ])(
        "toont $failure en laat de samenvatting open",
        async ({ error, message }) => {
          issuesMethods.updateMany.mockRejectedValue(error);
          await openBulkEdit();
          await choose(categorySelect(), 1);
          await click("Volgende");
          await click("1 onderwerp wijzigen");
          expect(showError).toHaveBeenCalledWith(message);
          expect(bulkEditDialog().props("open")).toBe(true);
          expect(bulkEditDialog().text()).toContain("Controleer de wijziging");
        },
      );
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
