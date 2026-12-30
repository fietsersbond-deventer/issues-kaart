// Beheeronderdelen openstellen voor gewone gebruikers.
// Opzet: helpers/apiRoutes.
import { describe, expect, it, vi } from "vitest";
import { superadmin, member } from "../../helpers/server";
import {
  context,
  setupApiRoutes,
  call,
  callWith,
} from "../../helpers/apiRoutes";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

setupApiRoutes();

describe("toegang tot beheeronderdelen", () => {
  const SECTIONS = "admin/sections";

  function closeForUsers(section: string) {
    context.db
      .prepare("UPDATE admin_sections SET open_to_users = 0 WHERE section = ?")
      .run(section);
  }

  // Per onderdeel een route die een gewone gebruiker standaard mag gebruiken.
  it.each([
    { section: "categories", route: "categories/index.post" },
    { section: "categories", route: "admin/categories/usage.get" },
    { section: "tags", route: "tags/index.post" },
    { section: "texts", route: "admin/texts/index.get" },
    { section: "texts", route: "texts/[key].patch" },
  ])(
    "weigert een gewone gebruiker $route met 403 als $section dicht staat",
    async ({ section, route }) => {
      closeForUsers(section);
      context.harness.event.context.user = member;

      await expect(call(route)).rejects.toMatchObject({ statusCode: 403 });
    },
  );

  it("laat een gewone gebruiker een open onderdeel gebruiken", async () => {
    context.harness.event.context.user = member;

    expect(await call("admin/texts/index.get")).toEqual(expect.any(Array));
  });

  it("laat een admin een dicht onderdeel gebruiken", async () => {
    closeForUsers("texts");

    expect(await call("admin/texts/index.get")).toEqual(expect.any(Array));
  });

  it("geeft de onderdelen die open staan voor gebruikers", async () => {
    context.harness.event.context.user = member;

    expect(await call(`${SECTIONS}.get`)).toEqual([
      "categories",
      "tags",
      "texts",
    ]);
  });

  it("laat een superadmin instellen welke onderdelen open staan", async () => {
    context.harness.event.context.user = superadmin;

    await callWith(`${SECTIONS}.put`, { openToUsers: ["tags", "import"] });

    expect(await call(`${SECTIONS}.get`)).toEqual(["import", "tags"]);
  });

  it("slaat ook een onderdeel op dat nog geen rij heeft", async () => {
    context.db
      .prepare("DELETE FROM admin_sections WHERE section = 'import'")
      .run();
    context.harness.event.context.user = superadmin;

    await callWith(`${SECTIONS}.put`, { openToUsers: ["import"] });

    expect(await call(`${SECTIONS}.get`)).toEqual(["import"]);
  });

  it("weigert een admin die de instelling wijzigt met 403", async () => {
    await expect(
      callWith(`${SECTIONS}.put`, { openToUsers: [] }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it.each([
    { openToUsers: undefined },
    { openToUsers: ["users"] },
    { openToUsers: "tags" },
  ])("weigert de instelling $openToUsers met 400", async ({ openToUsers }) => {
    context.harness.event.context.user = superadmin;

    await expect(
      callWith(`${SECTIONS}.put`, { openToUsers }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
