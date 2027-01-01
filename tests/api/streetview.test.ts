// Street View-voorvertoning.
// Mocks: de Nuxt/H3-laag (routeHarness uit helpers/server) en de
// streetView-hulpfuncties: elke stap geeft een vaste waarde terug.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeHarness } from "../helpers/server";

const streetview = vi.hoisted(() => ({
  resolveShareLink: vi.fn(),
  parseStreetViewUrl: vi.fn(),
  buildStreetViewThumbnailUrl: vi.fn(),
  fetchThumbnailAsDataUrl: vi.fn(),
  buildEmbedPbUrl: vi.fn(),
}));
vi.mock("../../server/utils/streetView", () => streetview);

let harness: ReturnType<typeof routeHarness>;

beforeEach(() => {
  harness = routeHarness();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
    const parse = (await import("../../server/api/streetview/parse.post"))
      .default;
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

  it("weigert een request zonder link met 400", async () => {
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
