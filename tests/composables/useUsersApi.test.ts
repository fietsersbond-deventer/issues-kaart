// @vitest-environment jsdom
//
// Verzoeken voor gebruikersbeheer.
// Opzet: helpers/apiComposables.
import { describe, expect, it } from "vitest";
import { useUsersApi } from "../../app/composables/useUsersApi";
import { setupApiComposables, lastRequest } from "../helpers/apiComposables";

setupApiComposables();

describe("gebruikers-API", () => {
  // Na elke geslaagde wijziging worden de gebruikers opnieuw geladen.
  it("verwijdert een gebruiker", async () => {
    await useUsersApi().remove(1);
    expect(lastRequest()).toMatchObject({
      url: "/api/admin/users/1",
      method: "DELETE",
    });
  });
});
