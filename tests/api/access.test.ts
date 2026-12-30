// Wie welke beheerroutes mag gebruiken.
// Opzet: helpers/apiRoutes.
import { describe, expect, it, vi } from "vitest";
import { superadmin, member } from "../helpers/server";
import { context, setupApiRoutes, call } from "../helpers/apiRoutes";

vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

setupApiRoutes();

describe("toegang", () => {
  const adminRoutes = [
    { route: "admin/users/index.get" },
    { route: "admin/users/index.post" },
    { route: "admin/users/[id].patch" },
    { route: "admin/users/[id].delete" },
    { route: "admin/users/[id]/reset-link.post" },
  ];

  it.each(adminRoutes)(
    "weigert een bezoeker op $route met 401",
    async ({ route }) => {
      context.harness.event.context.user = null;

      await expect(call(route)).rejects.toMatchObject({ statusCode: 401 });
    },
  );

  it.each(adminRoutes)(
    "weigert een gewone gebruiker op $route met 403",
    async ({ route }) => {
      context.harness.event.context.user = member;

      await expect(call(route)).rejects.toMatchObject({ statusCode: 403 });
    },
  );

  it("laat een superadmin de gebruikers zien", async () => {
    context.harness.event.context.user = superadmin;

    expect(await call("admin/users/index.get")).toHaveLength(3);
  });

  // De sessiecontrole komt vóór elke databasequery.
  it.each([
    { route: "categories/index.post" },
    { route: "categories/[id].patch" },
    { route: "categories/[id].delete" },
    { route: "texts/[key].patch" },
    { route: "tags/index.post" },
    { route: "tags/[id].patch" },
    { route: "tags/[id].delete" },
  ])(
    "weigert een bezoeker op $route met 401 zonder de database te raken",
    async ({ route }) => {
      context.harness.event.context.user = null;
      const prepare = vi.spyOn(context.db, "prepare");

      await expect(call(route)).rejects.toMatchObject({ statusCode: 401 });

      expect(prepare).not.toHaveBeenCalled();
      prepare.mockRestore();
    },
  );
});
