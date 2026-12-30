// Ondersteunende serverroutes: sitemap, robots.txt, afbeeldingen van
// onderwerpen, Street View-voorvertoningen, de Matomo-proxy, CSP-meldingen
// en de lijst met MDI-iconen (uit het echte Iconify-pakket).
//
// Echt: de route-handlers, sharp en een gemigreerde in-memory database met
// twee gebruikers en twee categorieën. Nep:
// - de Nuxt/H3-laag (routeHarness uit helpers/server; de test vult params,
//   query, body en headers zelf in en leest de responseheaders terug);
// - streetView-hulpfuncties: elke stap geeft een vaste waarde terug;
// - $fetch naar Matomo en useRuntimeConfig met een ingevulde Matomo-configuratie.
import defaultMapLayers from "../shared/mapLayers.json";
import type { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { migratedDatabase, routeHarness, seed } from "./helpers/server";
import { prepareIssueDescription } from "../server/utils/prepareIssueDescription";

const streetview = vi.hoisted(() => ({
  resolveShareLink: vi.fn(),
  parseStreetViewUrl: vi.fn(),
  buildStreetViewThumbnailUrl: vi.fn(),
  fetchThumbnailAsDataUrl: vi.fn(),
  buildEmbedPbUrl: vi.fn(),
}));
vi.mock("../server/utils/streetView", () => streetview);

let db: DatabaseSync;
vi.mock("../server/utils/db", () => ({ getDb: () => db }));

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

const MATOMO_URL = "https://analytics.example.test/";

function matomoConfig() {
  return {
    url: MATOMO_URL,
    authToken: "test-only",
    trackerUrl: "",
    scriptUrl: "",
  };
}

/** De twee formaten die de app opvraagt (zie shared/utils/imageVariants.ts). */
const THUMBNAIL = { width: "300", height: "300" };
const SOCIAL_PREVIEW = { width: "1200", height: "630", maxBytes: "1000000" };

/** "hello" als base64: geldige base64, maar geen echte afbeelding. */
const NOT_AN_IMAGE = "data:image/png;base64,aGVsbG8=";
const ISSUE_ID = "1";

function solidPng(width: number, height: number, background: string) {
  return sharp({ create: { width, height, channels: 3, background } })
    .png()
    .toBuffer();
}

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

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

let harness: ReturnType<typeof routeHarness>;
const fetchMock = vi.fn();
const config = {
  matomo: matomoConfig(),
  public: { matomo: { siteId: "7" } },
};

beforeEach(async () => {
  harness = routeHarness();
  db = await migratedDatabase();
  seed(db);
  vi.stubGlobal("useRuntimeConfig", () => config);
  vi.stubGlobal("$fetch", fetchMock);
  fetchMock.mockReset();
  config.matomo = matomoConfig();
  config.public.matomo.siteId = "7";
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function insertIssue(title: string, slug: string) {
  db.prepare(
    "INSERT INTO issues (title, slug, description, geometry, category_id) VALUES (?, ?, '', '{}', 1)",
  ).run(title, slug);
}

/** Maakt issue 1 aan, of werkt de beschrijving bij als het al bestaat. */
function setIssueDescription(html: string) {
  const { description, image_version } = prepareIssueDescription(db, html);
  db.prepare(
    "INSERT INTO issues (id, title, description, image_version, geometry, category_id) VALUES (1, 'x', ?, ?, '{}', 1) " +
      "ON CONFLICT(id) DO UPDATE SET description = excluded.description, image_version = excluded.image_version",
  ).run(description, image_version);
}

function setIssueImage(png: Buffer) {
  setIssueDescription(
    `<img src="data:image/png;base64,${png.toString("base64")}">`,
  );
}

/** Vraagt de afbeelding van issue 1 op met deze queryparameters. */
async function requestImage(query: Record<string, string> = {}) {
  const handler = (await import("../server/api/issues/[id]/image.get")).default;
  harness.input.params.id = ISSUE_ID;
  harness.input.query = query;
  return handler(harness.event);
}

/** Afmetingen en formaat van een afbeelding. */
async function imageInfo(image: Buffer | undefined) {
  const { width, height, format } = await sharp(image).metadata();
  return { width, height, format };
}

function responseHeader(name: string) {
  return harness.responseHeaders.get(name);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("sitemap", () => {
  async function sitemapUrls() {
    const handler = (await import("../server/api/sitemap/urls.get")).default;
    return handler(harness.event);
  }

  it("is leeg zonder onderwerpen", async () => {
    expect(await sitemapUrls()).toEqual([]);
  });

  it("noemt de kaartpagina van elk onderwerp, met een gecodeerde slug", async () => {
    insertIssue("First", "first");
    insertIssue("Special", "route & crossing");

    expect(await sitemapUrls()).toEqual([
      { loc: "/kaart/first" },
      { loc: "/kaart/route%20%26%20crossing" },
    ]);
  });

  it("slaat concepten (slug 'new') en onderwerpen zonder slug over", async () => {
    insertIssue("Draft", "new");
    insertIssue("Empty", "");

    expect(await sitemapUrls()).toEqual([]);
  });

  it("noemt een verwijderd onderwerp niet meer", async () => {
    insertIssue("First", "first");
    db.prepare("DELETE FROM issues WHERE slug = ?").run("first");

    expect(await sitemapUrls()).toEqual([]);
  });
});

describe("robots.txt", () => {
  it("staat alles toe en verwijst naar de sitemap van de geconfigureerde site", async () => {
    vi.stubGlobal("getSiteConfig", () => ({ url: "https://example.test/" }));
    const handler = (await import("../server/routes/robots.txt.get")).default;

    expect(handler(harness.event)).toBe(
      "User-agent: *\nAllow: /\nSitemap: https://example.test/sitemap.xml\n",
    );
    expect(responseHeader("Content-Type")).toBe("text/plain; charset=utf-8");
  });
});

describe("MDI-iconenlijst", () => {
  type Icon = {
    name: string;
    tags: string[];
    aliases: string[];
  };

  async function iconList() {
    const handler = (await import("../server/api/icons/mdi.get")).default;
    return handler(harness.event) as Icon[];
  }

  it("geeft elk icoon met voorvoegsel, tags en aliassen", async () => {
    const bike = (await iconList()).find((icon) => icon.name === "mdi-bike");

    expect(bike).toEqual({
      name: "mdi-bike",
      tags: ["Sport", "Transportation + Other"],
      aliases: ["directions-bike"],
    });
  });

  it("bevat de hele set, ook iconen zonder tag", async () => {
    const icons = await iconList();

    expect(icons.length).toBeGreaterThan(7000);
    expect(icons.some((icon) => icon.tags.length === 0)).toBe(true);
  });

  it("laat iconen weg die uit MDI zijn gehaald", async () => {
    const names = (await iconList()).map((icon) => icon.name);

    // Het Adobe-logo zit nog wel in het pakket, voor sites die het al gebruiken.
    expect(names).not.toContain("mdi-adobe");
  });

  it("laat de browser de lijst een dag bewaren", async () => {
    await iconList();

    expect(responseHeader("Cache-Control")).toBe("private, max-age=86400");
  });
});

describe("CSP-meldingen", () => {
  async function report(body: unknown) {
    const setStatus = vi.fn();
    vi.stubGlobal("setResponseStatus", setStatus);
    harness.input.body = body as Record<string, unknown>;
    const handler = (await import("../server/api/csp-report.post")).default;
    const result = await handler(harness.event);
    return { result, status: setStatus.mock.lastCall?.[1] };
  }

  it("logt de overtreden directive, de geblokkeerde bron en de pagina", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await report({
      "csp-report": {
        "effective-directive": "img-src",
        "blocked-uri": "https://tiles.example.test/1.png",
        "document-uri": "https://example.test/kaart",
      },
    });

    expect(warn).toHaveBeenCalledWith(
      "[csp]",
      "img-src",
      "blocked:",
      "https://tiles.example.test/1.png",
      "page:",
      "https://example.test/kaart",
    );
  });

  it("kort lange waarden in", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await report({ "csp-report": { "blocked-uri": "x".repeat(1000) } });

    expect(String(warn.mock.lastCall![3])).toHaveLength(300);
  });

  it("antwoordt met 204 en logt niets zonder melding", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(await report("geen json")).toEqual({ result: null, status: 204 });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("cachesleutel voor afbeeldingen", () => {
  const IMAGE_PATH = "/api/issues/2/image?v=1";
  const THUMBNAIL_PATH = `${IMAGE_PATH}&width=300&height=300`;
  let headers: Record<string, string>;

  function setImageVersion(version: string) {
    db.prepare(
      "INSERT INTO issues (id, title, description, geometry, category_id, image_version) VALUES (2, 'x', '', '{}', 1, ?) " +
        "ON CONFLICT(id) DO UPDATE SET image_version = excluded.image_version",
    ).run(version);
  }

  beforeEach(() => {
    setImageVersion("versie-1");
    headers = { host: "a.example.test" };
    // Nep voor h3: X-Forwarded-Host gaat voor Host als de route daarom vraagt.
    vi.stubGlobal(
      "getRequestHost",
      (_event: unknown, opts?: { xForwardedHost?: boolean }) =>
        (opts?.xForwardedHost && headers["x-forwarded-host"]) || headers.host,
    );
  });

  async function cacheKey(path: string) {
    const { imageCacheKey } = await import("../server/utils/imageCacheKey");
    return imageCacheKey({ path } as never);
  }

  it("is gelijk voor hetzelfde pad op dezelfde site", async () => {
    expect(await cacheKey(IMAGE_PATH)).toBe(await cacheKey(IMAGE_PATH));
  });

  it("verschilt per formaat", async () => {
    expect(await cacheKey(THUMBNAIL_PATH)).not.toBe(await cacheKey(IMAGE_PATH));
  });

  // Anders maakt elke verzonnen querystring een nieuwe entry in de cache.
  it("negeert de versie en andere parameters in de URL", async () => {
    expect(
      await cacheKey(
        "/api/issues/2/image?v=iets-anders&x=1&width=300&height=300",
      ),
    ).toBe(await cacheKey(THUMBNAIL_PATH));
    expect(await cacheKey("/api/issues/2/image")).toBe(
      await cacheKey(IMAGE_PATH),
    );
  });

  it("verandert als de afbeelding van het onderwerp verandert", async () => {
    const before = await cacheKey(THUMBNAIL_PATH);
    setImageVersion("versie-2");

    expect(await cacheKey(THUMBNAIL_PATH)).not.toBe(before);
  });

  it("verschilt per onderwerp", async () => {
    expect(await cacheKey("/api/issues/3/image?v=1")).not.toBe(
      await cacheKey(IMAGE_PATH),
    );
  });

  it("verschilt per site", async () => {
    const siteA = await cacheKey(IMAGE_PATH);
    headers.host = "b.example.test";

    expect(await cacheKey(IMAGE_PATH)).not.toBe(siteA);
  });

  it("negeert hoofdletters in de hostnaam", async () => {
    const siteA = await cacheKey(IMAGE_PATH);
    headers.host = "A.example.test";

    expect(await cacheKey(IMAGE_PATH)).toBe(siteA);
  });

  it("gebruikt achter een proxy de doorgegeven host, leesbaar in de sleutel", async () => {
    headers["x-forwarded-host"] = "c.example.test";

    // image_<host met _>_<8 tekens hash van host>_<16 tekens hash van pad>
    expect(await cacheKey(IMAGE_PATH)).toMatch(
      /^image_c_example_test_[0-9a-f]{8}_[0-9a-f]{16}$/,
    );
  });
});

describe("afbeelding van een onderwerp: fouten", () => {
  it("weigert een verzoek zonder issue-id met 400", async () => {
    const handler = (await import("../server/api/issues/[id]/image.get"))
      .default;

    await expect(handler(harness.event)).rejects.toMatchObject({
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

  it("stuurt type, lengte en hervalidatie mee in de headers", async () => {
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
    harness.input.headers["if-none-match"] = `W/${responseHeader("ETag")}`;

    expect(await requestImage(THUMBNAIL)).toBeUndefined();
    expect(setResponseStatus).toHaveBeenCalledWith(harness.event, 304);
  });

  it("stuurt de nieuwe afbeelding als de client een oude versie heeft", async () => {
    const setResponseStatus = vi.fn();
    vi.stubGlobal("setResponseStatus", setResponseStatus);
    setIssueImage(portrait);
    harness.input.headers["if-none-match"] = '"oude-versie"';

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

describe("foto op zijn eigen adres", () => {
  /** Vraagt /api/images/<hash> op. */
  async function requestStoredImage(hash: string) {
    const handler = (await import("../server/api/images/[hash].get")).default;
    harness.input.params.hash = hash;
    return handler(harness.event);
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
    const handler = (await import("../server/api/images/[hash].get")).default;
    harness.input.params.hash = String(
      db.prepare("SELECT image_version FROM issues WHERE id = 1").get()!
        .image_version,
    );
    return handler(harness.event);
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

    const { data } = db.prepare("SELECT data FROM images").get()!;
    expect(Buffer.from(data as Uint8Array)).toEqual(whitePhoto);
  });

  it("geeft een fout in plaats van een foto zonder vermelding", async () => {
    setStreetViewImage(Buffer.from("geen afbeelding"));

    await expect(requestStoredImage()).rejects.toThrow();
  });
});

describe("Street View-voorvertoning", () => {
  const SHARE_LINK = "https://maps.app.goo.gl/test";

  /** Elke stap van de echte verwerking geeft hier een vaste waarde terug. */
  function stubStreetViewSteps() {
    streetview.resolveShareLink.mockResolvedValue("resolved");
    streetview.parseStreetViewUrl.mockReturnValue({
      lat: 52,
      lng: 6,
      heading: 0,
      pitch: 0,
      panoId: "pano",
    });
    streetview.buildStreetViewThumbnailUrl.mockReturnValue("thumbnail");
    streetview.fetchThumbnailAsDataUrl.mockResolvedValue("data:preview");
    streetview.buildEmbedPbUrl.mockReturnValue("https://embed");
  }

  async function parseLink(url?: string) {
    const parse = (await import("../server/api/streetview/parse.post")).default;
    harness.input.body = url ? { url } : {};
    return parse(harness.event);
  }

  beforeEach(() => {
    harness.event.context.user = { id: 1 } as never;
  });

  it("weigert een bezoeker die niet is ingelogd met 401", async () => {
    harness.event.context.user = null;

    await expect(parseLink(SHARE_LINK)).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("weigert een verzoek zonder link met 400", async () => {
    await expect(parseLink()).rejects.toMatchObject({ statusCode: 400 });
  });

  it("geeft de positie, een voorvertoning en de embed-URL terug", async () => {
    stubStreetViewSteps();

    expect(await parseLink(SHARE_LINK)).toMatchObject({
      lat: 52,
      previewDataUrl: "data:preview",
      embedSrc: "https://embed",
    });
  });

  it("geeft de foutmelding van een mislukte stap door met 400", async () => {
    stubStreetViewSteps();
    streetview.resolveShareLink.mockRejectedValueOnce(
      new Error("Forbidden host"),
    );

    await expect(parseLink(SHARE_LINK)).rejects.toMatchObject({
      statusCode: 400,
      message: "Forbidden host",
    });
  });

  it("geeft een algemene melding als de fout geen Error is", async () => {
    stubStreetViewSteps();
    streetview.resolveShareLink.mockRejectedValueOnce("bad");

    await expect(parseLink(SHARE_LINK)).rejects.toMatchObject({
      statusCode: 400,
      message: "Kon de Street View link niet verwerken",
    });
  });
});

// Beide Matomo-routes weigeren met 400 als de URL of het token ontbreekt.
const missingMatomoSettings = [
  { setting: "url" as const },
  { setting: "authToken" as const },
];

describe("Matomo-script", () => {
  async function fetchScript() {
    const script = (await import("../server/api/profile/script.get")).default;
    return script(harness.event);
  }

  it.each(missingMatomoSettings)(
    "weigert met 400 als $setting niet is ingesteld",
    async ({ setting }) => {
      config.matomo[setting] = "";

      await expect(fetchScript()).rejects.toMatchObject({ statusCode: 400 });
    },
  );

  it("haalt matomo.js op bij de geconfigureerde server", async () => {
    fetchMock.mockResolvedValueOnce("script body");

    expect(await fetchScript()).toBe("script body");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://analytics.example.test/matomo.js",
      { method: "GET", timeout: 10000 },
    );
  });

  it("serveert het script als JavaScript", async () => {
    fetchMock.mockResolvedValueOnce("script body");

    await fetchScript();

    expect(responseHeader("Content-Type")).toBe("application/javascript");
  });

  it("geeft 500 als de Matomo-server niet bereikbaar is", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));

    await expect(fetchScript()).rejects.toMatchObject({ statusCode: 500 });
  });
});

describe("Matomo-configuratie bij de start", () => {
  beforeEach(() => {
    vi.stubGlobal("defineNitroPlugin", <T>(plugin: T) => plugin);
  });

  async function missing(overrides: {
    url?: string;
    authToken?: string;
    siteId?: string;
  }) {
    const { missingMatomoSettings } =
      await import("../server/plugins/check-matomo-config");
    const { url, authToken, siteId } = {
      url: MATOMO_URL,
      authToken: "test-only",
      siteId: "7",
      ...overrides,
    };
    return missingMatomoSettings({
      matomo: { url, authToken },
      public: { matomo: { siteId } },
    });
  }

  it("meldt niets als alles is ingesteld", async () => {
    expect(await missing({})).toEqual([]);
  });

  it("meldt niets als Matomo helemaal uit staat", async () => {
    expect(await missing({ url: "", authToken: "", siteId: "" })).toEqual([]);
  });

  it("noemt de ontbrekende instellingen van een halve configuratie", async () => {
    expect(await missing({ siteId: "" })).toEqual([
      "NUXT_PUBLIC_MATOMO_SITE_ID",
    ]);
    expect(await missing({ url: "", authToken: "" })).toEqual([
      "NUXT_MATOMO_URL",
      "NUXT_MATOMO_AUTH_TOKEN",
    ]);
  });

  it("logt de ontbrekende instellingen bij de start", async () => {
    config.public.matomo.siteId = "";
    const plugin = (await import("../server/plugins/check-matomo-config"))
      .default as unknown as () => void;

    plugin();

    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("NUXT_PUBLIC_MATOMO_SITE_ID"),
    );
  });
});

describe("Kaartlagen lezen bij de start", () => {
  beforeEach(() =>
    vi.stubGlobal("defineNitroPlugin", (plugin: unknown) => plugin),
  );

  const wmts = {
    url: "https://example.test/wmts",
    layer: "foto",
    matrixSet: "RD",
    projection: "EPSG:28992",
    format: "image/jpeg",
  };

  /** Een lijst met één laag met één bron. */
  function withSource(type: string, options: object) {
    return { layers: [{ label: "Laag", sources: [{ type, options }] }] };
  }

  async function errors(mapLayers: unknown) {
    const { mapLayersErrors } = await import("../server/plugins/map-layers");
    return mapLayersErrors(mapLayers);
  }

  it("keurt de standaardlagen goed", async () => {
    expect(await errors(defaultMapLayers)).toEqual([]);
  });

  it.each([
    {
      type: "XYZ",
      options: { url: "https://example.test/{z}/{x}/{y}.png", maxZoom: 18 },
    },
    {
      type: "TileWMS",
      options: {
        url: "https://example.test/wms",
        params: { LAYERS: "a,b", TRANSPARENT: true },
      },
    },
    {
      type: "WMTS",
      options: { ...wmts, tileZoomLevel: 14, tileMatrixPrefix: "RD:" },
    },
  ])("keurt een bron van type $type goed", async ({ type, options }) => {
    expect(await errors(withSource(type, options))).toEqual([]);
  });

  // Elke fout noemt de plek in de lijst en wat er mis is.
  it.each([
    {
      fault: "een lijst zonder layers",
      config: {},
      error: "/ must have required property 'layers'",
    },
    {
      fault: "een lege lijst",
      config: { layers: [] },
      error: "/layers must NOT have fewer than 1 items",
    },
    {
      fault: "een onbekend type",
      config: withSource("WFS", {}),
      error: '/layers/0/sources/0 value of tag "type" must be in oneOf',
    },
    {
      fault: "een XYZ-URL zonder tegelnummers",
      config: withSource("XYZ", { url: "https://example.test/" }),
      error: "/layers/0/sources/0/options/url must match pattern",
    },
    {
      fault: "een WMS zonder LAYERS",
      config: withSource("TileWMS", {
        url: "https://example.test/wms",
        params: {},
      }),
      error:
        "/layers/0/sources/0/options/params must have required property 'LAYERS'",
    },
    {
      fault: "een typefout in een optie",
      config: withSource("WMTS", { ...wmts, matrixset: "RD" }),
      error:
        "/layers/0/sources/0/options must NOT have additional properties: matrixset",
    },
    {
      fault: "een dubbel label",
      config: {
        layers: [...defaultMapLayers.layers, defaultMapLayers.layers[0]],
      },
      error: "label komt vaker voor: Licht",
    },
    {
      fault: "een dubbel label bij de overlays",
      config: {
        ...defaultMapLayers,
        overlays: [defaultMapLayers.overlays[0], defaultMapLayers.overlays[0]],
      },
      error: "label komt vaker voor: Fietspaden",
    },
    {
      fault: "een overlay met de naam van een achtergrond",
      config: {
        ...defaultMapLayers,
        overlays: [{ ...defaultMapLayers.overlays[0], label: "Licht" }],
      },
      error: "label komt vaker voor: Licht",
    },
  ])("meldt $fault", async ({ config: mapLayers, error }) => {
    expect(await errors(mapLayers)).toEqual([expect.stringContaining(error)]);
  });

  describe("bestand van de afdeling", () => {
    let directory: string;
    beforeEach(() => {
      directory = mkdtempSync(join(tmpdir(), "map-layers-"));
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      rmSync(directory, { recursive: true });
    });

    /** Start de plugin en geef de lagen die een bezoeker meekrijgt. */
    async function startWith(path: string) {
      vi.stubEnv("NUXT_MAP_LAYERS_PATH", path);
      const requestConfig = { public: { map: {} } };
      vi.stubGlobal("useRuntimeConfig", () => requestConfig);
      const plugin = (await import("../server/plugins/map-layers"))
        .default as unknown as (nitroApp: unknown) => void;
      plugin({
        hooks: { hook: (_name: string, onRequest: () => void) => onRequest() },
      });
      return requestConfig.public.map;
    }

    function writeLayers(content: string) {
      const path = join(directory, "kaartlagen.json");
      writeFileSync(path, content);
      return path;
    }

    it("geeft zonder pad de standaardlagen mee", async () => {
      const { layers, overlays } = defaultMapLayers;
      expect(await startWith("")).toEqual({ layers, overlays });
    });

    it("vervangt de standaardlagen door die uit het bestand", async () => {
      const own = withSource("WMTS", wmts);
      const path = writeLayers(JSON.stringify(own));
      expect(await startWith(path)).toEqual({ ...own, overlays: [] });
    });

    // De server start niet; de melding noemt het bestand.
    it.each([
      {
        fault: "een ongeldige lijst",
        content: '{"layers":[]}',
        error: "is ongeldig",
      },
      { fault: "kapotte JSON", content: '{"layers":[', error: "niet lezen" },
    ])("stopt de server bij $fault", async ({ content, error }) => {
      const path = writeLayers(content);
      await expect(startWith(path)).rejects.toThrow(error);
      await expect(startWith(path)).rejects.toThrow(path);
    });

    it("stopt de server als het bestand ontbreekt", async () => {
      const path = join(directory, "ontbreekt.json");
      await expect(startWith(path)).rejects.toThrow(`Kan ${path} niet lezen`);
    });
  });
});

describe("Matomo-tracking", () => {
  /** Request-headers en het directe verbindingsadres 9.9.9.9. */
  function setRequest(headers: Record<string, string>) {
    harness.event.node = {
      req: { headers, socket: { remoteAddress: "9.9.9.9" } },
    } as unknown as typeof harness.event.node;
  }

  async function track(
    body: Record<string, string> = { action_name: "Map" },
    query: Record<string, string> = {},
  ) {
    const proxy = (await import("../server/api/profile.post")).default;
    harness.input.body = body;
    harness.input.query = query;
    return proxy(harness.event);
  }

  /** De parameters van het laatste doorgestuurde verzoek. */
  function forwardedParams() {
    return new URLSearchParams(fetchMock.mock.lastCall![1].body as string);
  }

  function forwardedClientIp() {
    return forwardedParams().get("cip");
  }

  function forwardedUrl() {
    return fetchMock.mock.lastCall![0];
  }

  beforeEach(() => {
    setRequest({});
    fetchMock.mockResolvedValue("ok");
  });

  it.each(missingMatomoSettings)(
    "weigert met 400 als $setting niet is ingesteld",
    async ({ setting }) => {
      config.matomo[setting] = "";

      await expect(track()).rejects.toMatchObject({ statusCode: 400 });
    },
  );

  it("stuurt het verzoek door naar matomo.php en geeft het antwoord terug", async () => {
    expect(await track()).toBe("ok");

    expect(forwardedUrl()).toBe("https://analytics.example.test/matomo.php");
  });

  it("stuurt door naar een geconfigureerde tracker-URL", async () => {
    config.matomo.trackerUrl = "https://tracker.example.test/collect";

    await track();

    expect(forwardedUrl()).toBe("https://tracker.example.test/collect");
  });

  it("geeft de trackingparameters van de bezoeker door, met het token", async () => {
    await track({ action_name: "Map", url: "https://example.test/kaart" });

    const params = forwardedParams();
    expect(params.get("action_name")).toBe("Map");
    expect(params.get("url")).toBe("https://example.test/kaart");
    expect(params.get("token_auth")).toBe("test-only");
  });

  // Met het token mag een verzoek deze velden zetten; een bezoeker mag dat niet.
  it.each(["cdt", "country", "region", "city", "lat", "long"])(
    "laat het beschermde veld %s van de bezoeker weg",
    async (field) => {
      await track({ action_name: "Map", [field]: "1" }, { [field]: "1" });

      expect(forwardedParams().has(field)).toBe(false);
    },
  );

  it("gebruikt altijd de eigen site-ID en het eigen token", async () => {
    await track(
      { action_name: "Map", idsite: "99", token_auth: "fake", cip: "6.6.6.6" },
      { idsite: "98" },
    );

    const params = forwardedParams();
    expect(params.getAll("idsite")).toEqual(["7"]);
    expect(params.getAll("token_auth")).toEqual(["test-only"]);
    expect(params.getAll("cip")).toEqual(["9.9.9.9"]);
  });

  it("weigert met 400 als de site-ID niet is ingesteld", async () => {
    config.public.matomo.siteId = "";

    await expect(track()).rejects.toMatchObject({ statusCode: 400 });
  });

  // nginx vult X-Forwarded-For aan met het adres dat het zelf zag: alleen het
  // laatste adres komt niet van de bezoeker.
  it.each([
    {
      source: "het laatste adres in X-Forwarded-For",
      headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" },
      ip: "5.6.7.8",
    },
    {
      source: "het verbindingsadres, niet X-Real-IP",
      headers: { "x-real-ip": "2.2.2.2" },
      ip: "9.9.9.9",
    },
    { source: "het verbindingsadres", headers: {}, ip: "9.9.9.9" },
  ])("geeft als IP-adres $source door", async ({ headers, ip }) => {
    setRequest(headers);

    await track();

    expect(forwardedClientIp()).toBe(ip);
  });

  it("geeft geen fout aan de bezoeker als de Matomo-server niet bereikbaar is", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));

    await expect(track()).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });
});
