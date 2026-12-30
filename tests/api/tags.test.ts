// Tags beheren.
// Opzet: helpers/apiRoutes.
import { describe, expect, it, vi } from "vitest";
import { member } from "../helpers/server";
import {
  context,
  setupApiRoutes,
  call,
  callWith,
  countEvents,
} from "../helpers/apiRoutes";

vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

setupApiRoutes();

describe("tags", () => {
  type Tag = { id: number; tag: string };

  /** Maakt de tag "cafe" aan met label, beschrijving en icoon. */
  async function createCafeTag() {
    const tag = await callWith<Tag>("tags/index.post", {
      tag: " Café ",
      label: "Coffee",
      description: "Stop",
      icon: "mdi-coffee",
    });
    context.harness.input.params.id = String(tag.id);
    return tag;
  }

  function linkTagToNewIssue(tag: string) {
    context.db.exec(
      `INSERT INTO issues (id, title, description, geometry, category_id) VALUES (1, 'x', 'x', '{}', 1);
       INSERT INTO issue_tags (issue_id, tag_id) SELECT 1, id FROM tags WHERE tag = '${tag}'`,
    );
  }

  it("normaliseert de naam van een nieuwe tag: kleine letters, zonder accenten en spaties", async () => {
    expect(await createCafeTag()).toMatchObject({
      tag: "cafe",
      label: "Coffee",
      description: "Stop",
      icon: "mdi-coffee",
    });
  });

  it("weigert een nieuwe tag met een bestaande slug met 409 en laat de bestaande tag staan", async () => {
    await createCafeTag();

    await expect(
      callWith("tags/index.post", { tag: "cafe", label: "Iets anders" }),
    ).rejects.toMatchObject({ statusCode: 409 });

    expect(await call("tags/index.get")).toEqual([
      expect.objectContaining({ tag: "cafe", label: "Coffee" }),
    ]);
  });

  it("toont alle tags in de lijst", async () => {
    await createCafeTag();
    await callWith("tags/index.post", { tag: "bike" });

    expect(await call("tags/index.get")).toHaveLength(2);
  });

  it("zoekt tags op de genormaliseerde naam", async () => {
    await createCafeTag();
    await callWith("tags/index.post", { tag: "bike" });
    context.harness.input.query = { q: "Café" };

    expect(await call("tags/index.get")).toEqual([
      expect.objectContaining({ tag: "cafe" }),
    ]);
  });

  it("wijzigt alleen de meegestuurde velden en haalt spaties weg", async () => {
    await createCafeTag();

    expect(
      await callWith("tags/[id].patch", { description: " New " }),
    ).toMatchObject({
      tag: "cafe",
      label: "Coffee",
      description: "New",
      icon: "mdi-coffee",
    });
  });

  it("wist label, beschrijving en icoon met null; het label wordt dan de tagnaam", async () => {
    await createCafeTag();

    expect(
      await callWith("tags/[id].patch", {
        label: null,
        description: null,
        icon: null,
      }),
    ).toMatchObject({
      tag: "cafe",
      label: "cafe",
      description: null,
      icon: null,
    });
  });

  it("verwijdert een tag samen met de koppelingen aan onderwerpen", async () => {
    await createCafeTag();
    linkTagToNewIssue("cafe");

    expect(await call("tags/[id].delete")).toEqual({ success: true });

    expect(context.db.prepare("SELECT * FROM issue_tags").all()).toEqual([]);
  });

  it("geeft 404 bij het verwijderen van een tag die al verwijderd is", async () => {
    await createCafeTag();
    await call("tags/[id].delete");

    await expect(call("tags/[id].delete")).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it.each([
    { route: "tags/index.post" },
    { route: "tags/[id].patch" },
    { route: "tags/[id].delete" },
  ])("weigert $route zonder tag met 400", async ({ route }) => {
    await expect(call(route)).rejects.toMatchObject({ statusCode: 400 });
  });

  it("laat een gewone gebruiker tags aanmaken, wijzigen en verwijderen", async () => {
    context.harness.event.context.user = member;

    const tag = await callWith<Tag>("tags/index.post", { tag: "bike" });
    context.harness.input.params.id = String(tag.id);

    expect(tag).toMatchObject({ tag: "bike" });
    expect(await callWith("tags/[id].patch", { label: "Bike" })).toMatchObject({
      tag: "bike",
      label: "Bike",
    });
    expect(await call("tags/[id].delete")).toEqual({ success: true });
  });

  it("meldt aanmaken, wijzigen en verwijderen aan de clients", async () => {
    const changed = countEvents("tags:changed");

    await createCafeTag();
    await callWith("tags/[id].patch", { label: "Bike" });
    await call("tags/[id].delete");

    expect(changed).toHaveBeenCalledTimes(3);
  });
});
