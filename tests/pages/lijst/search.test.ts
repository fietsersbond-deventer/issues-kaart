// @vitest-environment jsdom
//
// Zoeken in de lijst.
// Opzet: helpers/listPage.
import { describe, expect, it } from "vitest";
import {
  context,
  setupListPage,
  DEFAULT_PAGE_SIZE,
  route,
  mountList,
  table,
  requestedQuery,
  setRouteQuery,
  typeSearch,
} from "../../helpers/listPage";

setupListPage();

describe("lijst: zoeken", () => {
  it("zet de zoekterm na een korte pauze als ?s= in de URL en behoudt de rest", async () => {
    route.query = { cat: "1", tag: "bike", other: "x" };
    await mountList();
    await typeSearch("crossing");
    expect(route.query).toEqual({
      cat: "1",
      tag: "bike",
      other: "x",
      s: "crossing",
    });
  });

  it("gaat bij een nieuwe zoekterm terug naar pagina 1", async () => {
    route.query = { page: "2" };
    await mountList();
    await typeSearch("crossing");
    expect(route.query.page).toBeUndefined();
    expect(table().props("page")).toBe(1);
  });

  it("stuurt zoekterm, pagina, paginagrootte en alleen de filters naar de server", async () => {
    route.query = { cat: "1", tag: "bike", other: "x", s: "crossing" };
    await mountList();
    expect(requestedQuery()).toEqual({
      page: 1,
      search: "crossing",
      itemsPerPage: DEFAULT_PAGE_SIZE,
      cat: "1",
      tag: "bike",
    });
  });

  it("onthoudt zoekterm en filters voor de link naar de lijst, zonder andere parameters", async () => {
    route.query = { cat: "1", tag: "bike", other: "x", s: "crossing" };
    await mountList();
    expect(globalThis.useState("last-list-query", () => ({})).value).toEqual({
      cat: "1",
      tag: "bike",
      s: "crossing",
    });
  });

  it("neemt een zoekterm uit de URL over bij terug- en vooruitbladeren", async () => {
    await mountList();
    await setRouteQuery({ s: "parking" });
    expect(
      (context.wrapper.get("input").element as HTMLInputElement).value,
    ).toBe("parking");
    expect(requestedQuery()).toMatchObject({ search: "parking" });
  });
});
