// robots.txt.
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

describe("robots.txt", () => {
  it("staat alles toe en verwijst naar de sitemap van de geconfigureerde site", async () => {
    vi.stubGlobal("getSiteConfig", () => ({ url: "https://example.test/" }));
    const handler = (await import("../../server/routes/robots.txt.get"))
      .default;

    expect(handler(harness.event)).toBe(
      "User-agent: *\nAllow: /\nSitemap: https://example.test/sitemap.xml\n",
    );
    expect(responseHeader("Content-Type")).toBe("text/plain; charset=utf-8");
  });
});
