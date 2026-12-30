// @vitest-environment jsdom
//
// Pagina's en paginagrootte (TablePagination).
// Opzet: helpers/listPage.
import { describe, expect, it } from "vitest";
import { flushPromises } from "@vue/test-utils";
import TablePagination from "../../../app/components/TablePagination.vue";
import {
  context,
  setupListPage,
  DEFAULT_PAGE_SIZE,
  TOTAL_RESULTS,
  mobile,
  route,
  router,
  mountList,
  table,
  requestedQuery,
  setRouteQuery,
  emitFromTable,
} from "../../helpers/listPage";

setupListPage();

describe("lijst: pagina's", () => {
  function paginations() {
    return context.wrapper.findAllComponents(TablePagination);
  }
  function bottomPager() {
    return paginations()[1]!.getComponent({ name: "VPagination" });
  }

  it("zet een andere pagina met push in de URL, zodat de terugknop werkt", async () => {
    route.query = { cat: "1", other: "x" };
    await mountList();
    await emitFromTable("update:page", 2);
    expect(router.push).toHaveBeenLastCalledWith({
      query: { cat: "1", other: "x", page: "2" },
    });
    expect(table().props("page")).toBe(2);
  });

  it("toont boven en onder de tabel paginering met het bereik van de pagina", async () => {
    route.query = { page: "2" };
    await mountList();
    expect(paginations()).toHaveLength(2);
    // Pagina 2 van 10 per pagina: resultaat 11 tot en met 12.
    expect(paginations()[0]!.text()).toContain("11–12 van 12");
  });

  it("toont op een breed scherm zeven knoppen en de knoppen voor eerste en laatste pagina", async () => {
    route.query = { page: "2" };
    await mountList();
    expect(bottomPager().props()).toMatchObject({
      modelValue: 2,
      length: Math.ceil(TOTAL_RESULTS / DEFAULT_PAGE_SIZE),
      totalVisible: 7,
      showFirstLastPage: true,
    });
  });

  it("toont op mobiel minder knoppen, zodat ze op het scherm passen", async () => {
    mobile.value = true;
    await mountList();
    expect(bottomPager().props()).toMatchObject({
      totalVisible: 5,
      showFirstLastPage: false,
    });
  });

  it("haalt de pagina uit de URL bij terugkeer naar pagina 1", async () => {
    route.query = { page: "2" };
    await mountList();
    bottomPager().vm.$emit("update:modelValue", 1);
    await flushPromises();
    expect(route.query.page).toBeUndefined();
    expect(
      paginations()[0]!
        .getComponent({ name: "VPagination" })
        .props("modelValue"),
    ).toBe(1);
  });

  it("gaat bij een ander filter terug naar pagina 1 zonder extra stap in de geschiedenis", async () => {
    route.query = { cat: "1", page: "3" };
    await mountList();
    await setRouteQuery({ cat: "2", page: "3" });
    expect(route.query).toEqual({ cat: "2" });
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
  });

  describe("paginagrootte", () => {
    it("zet een andere paginagrootte in de URL en begint op pagina 1", async () => {
      route.query = { s: "parking", page: "2" };
      await mountList();
      await emitFromTable("update:itemsPerPage", 25);
      expect(route.query).toEqual({ s: "parking", pageSize: "25" });
    });

    it("vraagt de gekozen paginagrootte op bij de server", async () => {
      await mountList();
      await emitFromTable("update:itemsPerPage", 25);
      expect(table().props("itemsPerPage")).toBe(25);
      expect(requestedQuery()).toMatchObject({ itemsPerPage: 25 });
    });

    it("laat de standaardgrootte weg uit de URL", async () => {
      route.query = { s: "parking", pageSize: "25" };
      await mountList();
      await emitFromTable("update:itemsPerPage", DEFAULT_PAGE_SIZE);
      expect(route.query).toEqual({ s: "parking" });
    });

    it("gebruikt de standaardgrootte als de URL meer dan 100 vraagt", async () => {
      // De zoek-API geeft hoogstens 100 onderwerpen per pagina.
      route.query = { pageSize: "500" };
      await mountList();
      expect(table().props("itemsPerPage")).toBe(DEFAULT_PAGE_SIZE);
    });
  });
});
