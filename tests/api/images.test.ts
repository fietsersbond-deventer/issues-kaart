// Foto's op hun eigen adres, en de bronvermelding in Street View-foto's.
// Opzet: helpers/issueImages.
import sharp from "sharp";
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  context,
  setupIssueImages,
  THUMBNAIL,
  SOCIAL_PREVIEW,
  NOT_AN_IMAGE,
  solidPng,
  setIssueDescription,
  setIssueImage,
  requestImage,
  responseHeader,
} from "../helpers/issueImages";

vi.mock("../../server/utils/db", () => ({ getDb: () => context.db }));

setupIssueImages();

describe("foto op zijn eigen adres", () => {
  /** Vraagt /api/images/<hash> op. */
  async function requestStoredImage(hash: string) {
    const handler = (await import("../../server/api/images/[hash].get"))
      .default;
    context.harness.input.params.hash = hash;
    return handler(context.harness.event);
  }

  it("geeft de foto met zijn type en een onbeperkte cachetijd", async () => {
    setIssueDescription(`<img src="${NOT_AN_IMAGE}">`);
    const hash = createHash("sha256").update("hello").digest("hex");

    expect(await requestStoredImage(hash)).toEqual(Buffer.from("hello"));
    expect(responseHeader("Content-Type")).toBe("image/png");
    expect(responseHeader("Cache-Control")).toBe(
      "private, max-age=31536000, immutable",
    );
  });

  it("geeft 404 voor een onbekende foto", async () => {
    await expect(requestStoredImage("onbekend")).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

describe("een foto meteen verwijderen", () => {
  const HASH = createHash("sha256").update("hello").digest("hex");

  async function deleteImage() {
    const handler = (await import("../../server/api/images/[hash].delete"))
      .default;
    context.harness.input.params.hash = HASH;
    return handler(context.harness.event);
  }

  function storedImages() {
    return context.db.prepare("SELECT hash FROM images").all().length;
  }

  it("lukt als de foto in geen enkele tekst meer staat", async () => {
    setIssueDescription(`<img src="${NOT_AN_IMAGE}">`);
    setIssueDescription("<p>Zonder foto</p>");

    expect(await deleteImage()).toEqual({ deleted: true });
    expect(storedImages()).toBe(0);
  });

  it("laat een foto staan die nog in een tekst staat", async () => {
    setIssueDescription(`<img src="${NOT_AN_IMAGE}">`);

    expect(await deleteImage()).toEqual({ deleted: false });
    expect(storedImages()).toBe(1);
  });
});

describe("bronvermelding in Street View-foto's", () => {
  const BLOCK_START =
    '<div class="streetview-embed" data-lat="52.2" data-lng="6.1" data-heading="0" data-pitch="0" data-fov="75" data-pano-id="BjdrQCpk2ioh8cKo77VL8A" data-embed-src="https://www.google.com/maps/embed?pb=!4v1">';
  /** Een egaal witte foto: elk donker punt hoort bij het vlak van "© Google". */
  let whitePhoto: Buffer;

  beforeAll(async () => {
    whitePhoto = await solidPng(640, 400, "#ffffff");
  });

  function setStreetViewImage(photo: Buffer) {
    setIssueDescription(
      `${BLOCK_START}<img src="data:image/png;base64,${photo.toString("base64")}"></div>`,
    );
  }

  /** Helderheid (0 zwart, 255 wit) van een blokje van 3 × 3 pixels linksonder. */
  async function cornerBrightness(image: Buffer | undefined) {
    const { height } = await sharp(image).metadata();
    const corner = await sharp(image)
      .extract({ left: 1, top: height - 4, width: 3, height: 3 })
      .toBuffer();
    return (await sharp(corner).stats()).channels[0]!.mean;
  }

  /** Vraagt de foto van onderwerp 1 op zijn eigen adres op. */
  async function requestStoredImage() {
    const handler = (await import("../../server/api/images/[hash].get"))
      .default;
    context.harness.input.params.hash = String(
      context.db.prepare("SELECT image_version FROM issues WHERE id = 1").get()!
        .image_version,
    );
    return handler(context.harness.event);
  }

  it("staat in de foto op zijn eigen adres, die een dag in de browsercache mag", async () => {
    setStreetViewImage(whitePhoto);

    expect(await cornerBrightness(await requestStoredImage())).toBeLessThan(
      150,
    );
    expect(responseHeader("Content-Type")).toBe("image/jpeg");
    expect(responseHeader("Cache-Control")).toBe("private, max-age=86400");
  });

  it.each([
    { name: "het origineel", query: {} },
    { name: "de thumbnail", query: THUMBNAIL },
    { name: "de voorvertoning voor sociale media", query: SOCIAL_PREVIEW },
  ])("staat in $name van het onderwerp", async ({ query }) => {
    setStreetViewImage(whitePhoto);

    expect(await cornerBrightness(await requestImage(query))).toBeLessThan(150);
  });

  it("staat niet in een gewone foto", async () => {
    setIssueImage(whitePhoto);

    expect(await cornerBrightness(await requestStoredImage())).toBe(255);
  });

  it("laat de opgeslagen foto ongewijzigd", async () => {
    setStreetViewImage(whitePhoto);

    await requestStoredImage();

    const { data } = context.db.prepare("SELECT data FROM images").get()!;
    expect(Buffer.from(data as Uint8Array)).toEqual(whitePhoto);
  });

  it("geeft een fout in plaats van een foto zonder vermelding", async () => {
    setStreetViewImage(Buffer.from("geen afbeelding"));

    await expect(requestStoredImage()).rejects.toThrow();
  });
});
