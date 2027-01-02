// De afbeelding van een onderwerp: origineel, vaste formaten en ETag.
// Opzet: helpers/issueImages.
import sharp from "sharp";
import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  context,
  setupIssueImages,
  imageInfo,
  THUMBNAIL,
  SOCIAL_PREVIEW,
  NOT_AN_IMAGE,
  solidPng,
  setIssueDescription,
  setIssueImage,
  requestImage,
  responseHeader,
} from "../../helpers/issueImages";

vi.mock("../../../server/utils/db", () => ({ getDb: () => context.db }));

/** Een staande afbeelding van 800 × 1600 pixels. */
let portrait: Buffer;
/**
 * Een liggende afbeelding van 2400 × 1260 met willekeurige pixels. Ruis
 * comprimeert slecht, dus de route moet de JPEG-kwaliteit verlagen om onder
 * de bytegrens te blijven.
 */
let noisyLandscape: Buffer;

beforeAll(async () => {
  portrait = await solidPng(800, 1600, "#00ff00");
  noisyLandscape = await sharp(randomBytes(2400 * 1260 * 3), {
    raw: { width: 2400, height: 1260, channels: 3 },
  })
    .png()
    .toBuffer();
});

setupIssueImages();

describe("afbeelding van een onderwerp: fouten", () => {
  it("weigert een request zonder issue-id met 400", async () => {
    const handler = (await import("../../../server/api/issues/[id]/image.get"))
      .default;

    await expect(handler(context.harness.event)).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("geeft 404 voor een onbekend onderwerp", async () => {
    await expect(requestImage()).rejects.toMatchObject({ statusCode: 404 });
  });

  it("geeft 404 voor een onderwerp zonder afbeelding", async () => {
    setIssueDescription("no image");

    await expect(requestImage()).rejects.toMatchObject({ statusCode: 404 });
  });

  it("geeft 500 als een verkleinde versie gevraagd wordt van iets dat geen afbeelding is", async () => {
    setIssueDescription(`<img src="${NOT_AN_IMAGE}">`);

    await expect(requestImage(THUMBNAIL)).rejects.toMatchObject({
      statusCode: 500,
    });
    expect(console.error).toHaveBeenCalled();
  });
});

describe("afbeelding van een onderwerp: origineel", () => {
  it("geeft zonder afmetingen de gedecodeerde afbeelding met cacheheaders", async () => {
    setIssueDescription(`<img src="${NOT_AN_IMAGE}">`);

    expect(await requestImage()).toEqual(Buffer.from("hello"));
    expect(responseHeader("Content-Type")).toBe("image/png");
    expect(responseHeader("Cache-Control")).toBe("public, max-age=3600");
  });
});

describe("afbeelding van een onderwerp: alleen vaste formaten", () => {
  // Elk ander formaat zou sharp laten rekenen en een cache-entry opleveren.
  it.each([
    { width: "abc", height: "-5" },
    { width: "300" },
    { width: "301", height: "301" },
    { width: "4000", height: "4000" },
    { maxBytes: "5000" },
    { width: "1200", height: "630" },
    { ...THUMBNAIL, maxBytes: "5000" },
  ])("weigert %o met 400", async (query) => {
    setIssueImage(portrait);

    await expect(requestImage(query)).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe("afbeelding van een onderwerp: verkleinde JPEG", () => {
  it("past een grote afbeelding precies in het voorvertoningsformaat, onder de bytegrens", async () => {
    setIssueImage(noisyLandscape);

    const preview = await requestImage(SOCIAL_PREVIEW);

    // 2400 × 1260 heeft dezelfde verhouding als 1200 × 630.
    expect(await imageInfo(preview)).toEqual({
      width: 1200,
      height: 630,
      format: "jpeg",
    });
    expect(preview!.length).toBeLessThanOrEqual(1_000_000);
  });

  it("stuurt type, lengte en revalidation mee in de headers", async () => {
    setIssueImage(noisyLandscape);

    const preview = await requestImage(SOCIAL_PREVIEW);

    expect(responseHeader("Content-Type")).toBe("image/jpeg");
    expect(responseHeader("Content-Length")).toBe(preview!.length);
    expect(responseHeader("Cache-Control")).toContain("must-revalidate");
  });

  it("laat het origineel in de database ongemoeid", async () => {
    setIssueImage(noisyLandscape);

    await requestImage(SOCIAL_PREVIEW);

    // Buffer.equals: toEqual doet seconden over een foto van 9 MB.
    expect(noisyLandscape.equals((await requestImage())!)).toBe(true);
  });

  it("behoudt de verhouding van een staande afbeelding", async () => {
    setIssueImage(portrait);

    // 800 × 1600 binnen 1200 × 630: de hoogte bepaalt, 630 / 2 = 315 breed.
    expect(await imageInfo(await requestImage(SOCIAL_PREVIEW))).toEqual({
      width: 315,
      height: 630,
      format: "jpeg",
    });
  });

  it("vergroot een kleine afbeelding niet", async () => {
    setIssueImage(await solidPng(200, 400, "#ff0000"));

    expect(await imageInfo(await requestImage(SOCIAL_PREVIEW))).toEqual({
      width: 200,
      height: 400,
      format: "jpeg",
    });
  });

  it("maakt een thumbnail binnen een vierkant van 300 pixels", async () => {
    setIssueImage(portrait);

    expect(await imageInfo(await requestImage(THUMBNAIL))).toEqual({
      width: 150,
      height: 300,
      format: "jpeg",
    });
  });
});

describe("afbeelding van een onderwerp: ETag", () => {
  it("is een SHA-256-hash tussen aanhalingstekens", async () => {
    setIssueImage(portrait);

    await requestImage(THUMBNAIL);

    expect(responseHeader("ETag")).toMatch(/^"[0-9a-f]{64}"$/);
  });

  it("antwoordt 304 zonder inhoud als de client de huidige versie heeft", async () => {
    const setResponseStatus = vi.fn();
    vi.stubGlobal("setResponseStatus", setResponseStatus);
    setIssueImage(portrait);
    await requestImage(THUMBNAIL);
    context.harness.input.headers["if-none-match"] =
      `W/${responseHeader("ETag")}`;

    expect(await requestImage(THUMBNAIL)).toBeUndefined();
    expect(setResponseStatus).toHaveBeenCalledWith(context.harness.event, 304);
  });

  it("stuurt de nieuwe afbeelding als de client een oude versie heeft", async () => {
    const setResponseStatus = vi.fn();
    vi.stubGlobal("setResponseStatus", setResponseStatus);
    setIssueImage(portrait);
    context.harness.input.headers["if-none-match"] = '"oude-versie"';

    expect(await imageInfo(await requestImage(THUMBNAIL))).toMatchObject({
      format: "jpeg",
    });
    expect(setResponseStatus).not.toHaveBeenCalled();
  });

  it("verandert als de afbeelding verandert", async () => {
    setIssueImage(portrait);
    await requestImage(THUMBNAIL);
    const before = responseHeader("ETag");

    setIssueImage(await solidPng(200, 400, "#ff0000"));
    await requestImage(THUMBNAIL);

    expect(responseHeader("ETag")).not.toBe(before);
  });

  it("verschilt per formaat", async () => {
    setIssueImage(portrait);
    await requestImage(THUMBNAIL);
    const before = responseHeader("ETag");

    await requestImage(SOCIAL_PREVIEW);

    expect(responseHeader("ETag")).not.toBe(before);
  });
});
