// @vitest-environment jsdom
//
// Afbeeldingen voor de import ophalen en uploaden.
// Opzet: helpers/apiComposables.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useImportImages } from "../../app/composables/useImportImages";
import { setupApiComposables } from "../helpers/apiComposables";

setupApiComposables();

describe("importafbeeldingen", () => {
  // Mock-import-API. downloadImage geeft "import-image:<url>" terug, behalve:
  // - "bad": serverfout met melding in `data.message`;
  // - "plain": gewone Error;
  // - "odd": gooit iets dat geen Error is;
  // - "flaky": mislukt alleen de eerste keer.
  // uploadImage geeft altijd "import-image:kmz" terug.
  const KMZ_SOURCE = "kmz-file:a.png";
  const MISSING_KMZ_SOURCE = "kmz-file:missing.png";
  const kmzImage = { bytes: new Uint8Array([1]), type: "image/png" };
  const archive = new Map([[KMZ_SOURCE, kmzImage]]);

  let flakyFailed: boolean;
  const downloadImage = vi.fn(async (url: string) => {
    if (url === "bad") {
      throw Object.assign(new Error("x"), { data: { message: "HTTP 404" } });
    }
    if (url === "plain") throw new Error("Netwerkfout");
    if (url === "odd") throw "odd";
    if (url === "flaky" && !flakyFailed) {
      flakyFailed = true;
      throw new Error("Tijdelijk");
    }
    return `import-image:${url}`;
  });
  const uploadImage = vi.fn(async () => "import-image:kmz");

  beforeEach(() => {
    flakyFailed = false;
    downloadImage.mockClear();
    uploadImage.mockClear();
    vi.stubGlobal("useImportApi", () => ({ downloadImage, uploadImage }));
  });

  function sourcesWith(images: { value: Array<{ source: string }> }) {
    return images.value.map(({ source }) => source);
  }

  it("laat externe afbeeldingen door de server downloaden", async () => {
    const images = useImportImages();
    await images.download(["ok1"]);
    expect(images.replacements()).toEqual(
      new Map([["ok1", "import-image:ok1"]]),
    );
  });

  it("uploadt afbeeldingen uit het KMZ-bestand", async () => {
    const images = useImportImages();
    await images.download([KMZ_SOURCE], archive);
    expect(uploadImage).toHaveBeenCalledWith(kmzImage);
    expect(images.replacements()).toEqual(
      new Map([[KMZ_SOURCE, "import-image:kmz"]]),
    );
  });

  // Elke soort fout geeft een eigen melding.
  it.each([
    { source: "bad", error: "HTTP 404" },
    { source: "plain", error: "Netwerkfout" },
    { source: "odd", error: "Verwerken mislukt" },
    {
      source: MISSING_KMZ_SOURCE,
      error: "Afbeelding ontbreekt in het KMZ-bestand",
    },
  ])("meldt '$error' als $source mislukt", async ({ source, error }) => {
    const images = useImportImages();
    await images.download([source], archive);
    expect(images.failed.value).toMatchObject([{ source, error }]);
  });

  it("verwerkt geslaagde en mislukte afbeeldingen allemaal", async () => {
    const images = useImportImages();
    await images.download(["ok1", "bad", KMZ_SOURCE, "plain"], archive);
    expect(sourcesWith(images.done)).toEqual(["ok1", KMZ_SOURCE]);
    expect(sourcesWith(images.failed)).toEqual(["bad", "plain"]);
  });

  it("vervangt een mislukte afbeelding door null, zodat hij verdwijnt", async () => {
    const images = useImportImages();
    await images.download(["bad"]);
    expect(images.replacements()).toEqual(new Map([["bad", null]]));
  });

  it("is na afloop niet meer bezig", async () => {
    const images = useImportImages();
    await images.download(["ok1", "bad"]);
    expect(images.isDownloading.value).toBe(false);
  });

  it("downloadt al verwerkte afbeeldingen niet opnieuw", async () => {
    const images = useImportImages();
    await images.download(["ok1"]);
    await images.download(["ok1", "ok2"]);
    expect(downloadImage.mock.calls.map(([url]) => url)).toEqual([
      "ok1",
      "ok2",
    ]);
    expect(sourcesWith(images.done)).toEqual(["ok1", "ok2"]);
  });

  it("probeert mislukte afbeeldingen opnieuw", async () => {
    const images = useImportImages();
    await images.download(["flaky"]);

    await images.retryFailed();

    expect(images.failed.value).toEqual([]);
    expect(sourcesWith(images.done)).toEqual(["flaky"]);
  });

  it("reset maakt de lijst leeg", async () => {
    const images = useImportImages();
    await images.download(["ok1"]);
    images.reset();
    expect(images.images.value).toEqual([]);
  });
});
