// @vitest-environment jsdom
//
// De lijst met onderwerpen: resultaten, naar een onderwerp gaan en live bijwerken.
// Opzet: helpers/listPage.
import { beforeEach, describe, expect, it } from "vitest";
import { flushPromises } from "@vue/test-utils";
import {
  context,
  setupListPage,
  crossing,
  TOTAL_RESULTS,
  route,
  navigateTo,
  useSeoMeta,
  ORGANIZATION_NAME,
  refreshList,
  loggedIn,
  unsubscribe,
  mountList,
  table,
  emitFromTable,
} from "../../helpers/listPage";

setupListPage();

describe("lijst: resultaten", () => {
  it("toont de gevonden onderwerpen en geeft het totaal door aan de tabel", async () => {
    await mountList();
    expect(context.wrapper.text()).toContain("Safe crossing");
    expect(table().props("itemsLength")).toBe(TOTAL_RESULTS);
  });

  it("geeft de pagina een beschrijving met de naam van de afdeling", async () => {
    await mountList();
    const { description } = useSeoMeta.mock.calls.at(-1)![0];
    expect(description()).toBe(
      `Alle onderwerpen van ${ORGANIZATION_NAME} in een lijst, met zoeken en filteren.`,
    );
  });

  it("vult bij elk onderwerp de categorie in, als die bestaat", async () => {
    await mountList();
    const categories = table()
      .props("items")
      .map((item: { category?: { name: string } }) => item.category?.name);
    expect(categories).toEqual(["Routes", undefined]);
  });

  it("toont een miniatuur van 300×300 alleen bij onderwerpen met een afbeelding", async () => {
    await mountList();
    expect(
      context.wrapper.findAll("img").map((img) => img.attributes("src")),
    ).toEqual(["/api/issues/1/image?width=300&height=300"]);
  });

  it("zoekt opnieuw na in- of uitloggen", async () => {
    await mountList();
    expect(context.fetchOptions.watch).toEqual([loggedIn]);
  });
});

describe("lijst: naar een onderwerp gaan", () => {
  beforeEach(() => {
    route.query = { cat: "1", tag: "bike", other: "x" };
  });

  it("opent het onderwerp op de kaart en neemt alleen de filters mee", async () => {
    await mountList();
    await emitFromTable("click:row", new Event("click"), { item: crossing });
    expect(navigateTo).toHaveBeenCalledWith({
      path: "/kaart/1",
      query: { cat: "1", tag: "bike" },
    });
  });

  it("gebruikt de slug in het adres als het onderwerp er een heeft", async () => {
    await mountList();
    await emitFromTable("click:row", new Event("click"), {
      item: { id: 2, slug: "parking" },
    });
    expect(navigateTo).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/kaart/parking" }),
    );
  });
});

describe("lijst: live bijwerken", () => {
  // Wijzigingen in onderwerpen en opmerkingen veranderen de resultaten.
  it.each(["issue-created", "issues-modified", "comment-deleted"])(
    "ververst de resultaten bij het bericht %s",
    async (type) => {
      await mountList();
      context.receiveRealtime({ type });
      expect(refreshList).toHaveBeenCalledTimes(1);
    },
  );

  it("ververst niet bij andere berichten", async () => {
    await mountList();
    context.receiveRealtime({ type: "lock-acquired" });
    expect(refreshList).not.toHaveBeenCalled();
  });

  it("ververst de resultaten na het herstellen van de verbinding", async () => {
    await mountList();
    context.reconnect();
    await flushPromises();
    expect(refreshList).toHaveBeenCalledTimes(1);
  });

  it("stopt met luisteren als de lijst wordt verlaten", async () => {
    await mountList();
    context.wrapper.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
