// De lijst met MDI-iconen, uit het echte Iconify-pakket.
// Mocks: de Nuxt/H3-laag (routeHarness uit helpers/server).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeHarness } from "../helpers/server";

let harness: ReturnType<typeof routeHarness>;

beforeEach(() => {
  harness = routeHarness();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function responseHeader(name: string) {
  return harness.responseHeaders.get(name);
}

describe("MDI-iconenlijst", () => {
  type Icon = {
    name: string;
    tags: string[];
    aliases: string[];
  };

  async function iconList() {
    const handler = (await import("../../server/api/icons/mdi.get")).default;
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
