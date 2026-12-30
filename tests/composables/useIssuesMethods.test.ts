// @vitest-environment jsdom
//
// Verzoeken om onderwerpen op te slaan en te verwijderen.
// Opzet: helpers/apiComposables.
import { describe, expect, it } from "vitest";
import { useIssuesMethods } from "../../app/composables/useIssuesMethods";
import {
  setupApiComposables,
  fetch,
  lastRequest,
} from "../helpers/apiComposables";

setupApiComposables();

describe("onderwerpen-API", () => {
  const draft = { title: "New", description: "text", tags: [] };

  it("haalt een onderwerp op", async () => {
    await useIssuesMethods().get(1);
    expect(fetch).toHaveBeenLastCalledWith("/api/issues/1", { method: "GET" });
  });

  it("maakt een onderwerp aan", async () => {
    await useIssuesMethods().create(draft);
    expect(fetch).toHaveBeenLastCalledWith("/api/issues", {
      method: "POST",
      body: draft,
    });
  });

  it("wijzigt een onderwerp", async () => {
    const methods = useIssuesMethods();
    const issue = { id: 1, ...draft } as Parameters<typeof methods.update>[1];
    await methods.update(1, issue);
    expect(fetch).toHaveBeenLastCalledWith("/api/issues/1", {
      method: "PATCH",
      body: issue,
    });
  });

  it("vraagt de server om een unieke slug", async () => {
    fetch.mockResolvedValueOnce({ slug: "de-brink-op-slot-2" });

    const result = await useIssuesMethods().getUniqueSlug(
      "de brink op slot",
      1,
    );

    expect(result).toEqual({ slug: "de-brink-op-slot-2" });
    expect(fetch).toHaveBeenLastCalledWith("/api/issues/slug", {
      method: "POST",
      body: { slug: "de brink op slot", issueId: 1 },
    });
  });

  it("verwijdert een onderwerp en geeft alleen het id terug", async () => {
    expect(await useIssuesMethods().remove(1)).toEqual({ id: 1 });
    expect(lastRequest()).toMatchObject({
      url: "/api/issues/1",
      method: "DELETE",
    });
  });

  it("haalt de verwijderde foto's van een onderwerp op", async () => {
    await useIssuesMethods().getRemovedImages(1);
    expect(fetch).toHaveBeenLastCalledWith("/api/issues/1/removed-images");
  });

  it("verwijdert een foto van een onderwerp definitief", async () => {
    await useIssuesMethods().deleteRemovedImage(1, "abc");
    expect(lastRequest()).toMatchObject({
      url: "/api/issues/1/removed-images/abc",
      method: "DELETE",
    });
  });

  it("geeft de URL van de afbeelding van een onderwerp", () => {
    expect(useIssuesMethods().getImageUrl(4)).toBe("/api/issues/4/image");
  });

  it("geeft een mislukt verzoek door als fout", async () => {
    fetch.mockRejectedValueOnce(new Error("offline"));
    await expect(useIssuesMethods().create(draft)).rejects.toThrow("offline");
  });
});
