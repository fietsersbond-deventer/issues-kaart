// Teksten van de site.
// Opzet: helpers/apiRoutes.
import { describe, expect, it, vi } from "vitest";
import { admin } from "../helpers/server";
import { context, setupApiRoutes, call, callWith } from "../helpers/apiRoutes";

vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

setupApiRoutes();

describe("teksten", () => {
  it("toont alle teksten", async () => {
    // De vier teksten uit migratie 0012 en de twee uit 0023.
    expect(await call("texts/index.get")).toHaveLength(6);
  });

  it("wijzigt een tekst", async () => {
    context.harness.input.params.key = "navbar.header";

    expect(
      await callWith("texts/[key].patch", { text: "Plain title" }),
    ).toMatchObject({
      key: "navbar.header",
      text: "Plain title",
      text_type: "plain",
    });
  });

  it("toont in het beheer wie een tekst het laatst wijzigde", async () => {
    context.harness.input.params.key = "navbar.header";
    await callWith("texts/[key].patch", { text: "Plain title" });

    expect(await call("admin/texts/index.get")).toContainEqual(
      expect.objectContaining({
        key: "navbar.header",
        updated_by_name: admin.name,
      }),
    );
  });

  it("weigert een ongeldige URL in een URL-tekst met 400", async () => {
    context.harness.input.params.key = "navbar.websiteUrl";

    await expect(
      callWith("texts/[key].patch", { text: "javascript:alert(1)" }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("weigert een wijziging zonder sleutel met 400", async () => {
    await expect(call("texts/[key].patch")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("weigert een wijziging zonder tekst met 400", async () => {
    context.harness.input.params.key = "navbar.header";

    await expect(call("texts/[key].patch")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("geeft 404 voor een onbekende sleutel", async () => {
    context.harness.input.params.key = "missing";

    await expect(
      callWith("texts/[key].patch", { text: "valid" }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
