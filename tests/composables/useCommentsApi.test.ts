// @vitest-environment jsdom
//
// Verzoeken voor reacties.
// Opzet: helpers/apiComposables.
import { describe, expect, it } from "vitest";
import { useCommentsApi } from "../../app/composables/useCommentsApi";
import { setupApiComposables, fetch } from "../helpers/apiComposables";

setupApiComposables();

describe("reacties-API", () => {
  it("haalt de reacties van een onderwerp op", async () => {
    await useCommentsApi().list(1);
    expect(fetch).toHaveBeenLastCalledWith("/api/issues/1/comments", {
      method: "GET",
    });
  });

  it("plaatst een reactie bij een onderwerp", async () => {
    await useCommentsApi().create(1, "New comment");
    expect(fetch).toHaveBeenLastCalledWith("/api/issues/1/comments", {
      method: "POST",
      body: { body: "New comment" },
    });
  });

  it("wijzigt een reactie", async () => {
    await useCommentsApi().update(2, "Updated comment");
    expect(fetch).toHaveBeenLastCalledWith("/api/comments/2", {
      method: "PATCH",
      body: { body: "Updated comment" },
    });
  });

  it("verwijdert een reactie standaard zacht", async () => {
    await useCommentsApi().remove(2);
    expect(fetch).toHaveBeenLastCalledWith("/api/comments/2", {
      method: "DELETE",
    });
  });

  it("verwijdert een reactie definitief als dat gevraagd wordt", async () => {
    await useCommentsApi().remove(2, true);
    expect(fetch).toHaveBeenLastCalledWith("/api/comments/2?hard=true", {
      method: "DELETE",
    });
  });
});
