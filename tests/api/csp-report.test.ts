// CSP-meldingen van de browser.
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

describe("CSP-meldingen", () => {
  async function report(body: unknown) {
    const setStatus = vi.fn();
    vi.stubGlobal("setResponseStatus", setStatus);
    harness.input.body = body as Record<string, unknown>;
    const handler = (await import("../../server/api/csp-report.post")).default;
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
