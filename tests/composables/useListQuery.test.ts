// @vitest-environment jsdom
//
// De link naar de lijst, met de laatste zoekopdracht.
// Opzet: helpers/stateComposables.
import { describe, expect, it, vi } from "vitest";
import { useFilterQuery } from "../../app/composables/useFilterQuery";
import { useListQuery } from "../../app/composables/useListQuery";
import {
  context,
  setupStateComposables,
  stubRoute,
} from "../helpers/stateComposables";

setupStateComposables();

describe("link naar de lijst", () => {
  const LAST_LIST_QUERY = {
    s: "crossing",
    page: "3",
    pageSize: "25",
    cat: "1",
  };

  function listLink() {
    const route = stubRoute({});
    vi.stubGlobal("useFilterQuery", useFilterQuery);
    return { route, ...context.scope.run(() => useListQuery())! };
  }

  it("is leeg zolang de lijst nog geen zoekopdracht heeft onthouden", () => {
    expect(listLink().listQuery.value).toEqual({});
  });

  it("bevat zoekterm, pagina en paginagrootte zolang de filters gelijk zijn", () => {
    const { route, listQuery, rememberListQuery } = listLink();
    // Onbekende parameters en lege waarden worden niet onthouden.
    rememberListQuery({ ...LAST_LIST_QUERY, other: "x", tag: "" });
    route.query = { cat: "1" };
    expect(listQuery.value).toEqual(LAST_LIST_QUERY);
  });

  it("laat de pagina weg als de filters veranderd zijn, omdat die misschien niet meer bestaat", () => {
    const { route, listQuery, rememberListQuery } = listLink();
    rememberListQuery(LAST_LIST_QUERY);
    route.query = { cat: "2", tag: "bike" };
    expect(listQuery.value).toEqual({
      s: "crossing",
      pageSize: "25",
      cat: "2",
      tag: "bike",
    });
  });
});
