// @vitest-environment jsdom
//
// Verzoeken voor de import.
// Opzet: helpers/apiComposables.
import { describe, expect, it } from "vitest";
import { useImportApi } from "../../app/composables/useImportApi";
import {
  setupApiComposables,
  fetch,
  lastRequest,
} from "../helpers/apiComposables";

setupApiComposables();

describe("import-API", () => {
  it("laat de server een externe afbeelding downloaden en geeft de referentie terug", async () => {
    fetch.mockResolvedValueOnce({ ref: "import-image:1" });

    const ref = await useImportApi().downloadImage("https://img.test/a.png");

    expect(ref).toBe("import-image:1");
    expect(fetch).toHaveBeenLastCalledWith("/api/admin/import/image", {
      method: "POST",
      body: { url: "https://img.test/a.png" },
    });
  });

  it("uploadt een afbeelding uit een KMZ-bestand als blob van het juiste type", async () => {
    fetch.mockResolvedValueOnce({ ref: "import-image:2" });
    const bytes = new Uint8Array([1, 2]);

    const ref = await useImportApi().uploadImage({ bytes, type: "image/png" });

    expect(ref).toBe("import-image:2");
    const { headers, body } = lastRequest();
    expect(headers).toEqual({ "Content-Type": "image/png" });
    expect(body).toBeInstanceOf(Blob);
    expect((body as Blob).size).toBe(bytes.length);
  });

  it("stuurt de import naar de server", async () => {
    const request = {
      geojson: { type: "FeatureCollection" as const, features: [] },
      settings: { title: "T", description: "D", fields: [] },
      mappings: {},
    };
    await useImportApi().importIssues(request);
    expect(fetch).toHaveBeenLastCalledWith("/api/admin/import", {
      method: "POST",
      body: request,
    });
  });
});
