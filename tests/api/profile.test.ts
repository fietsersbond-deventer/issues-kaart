// De Matomo-proxy: het script en de tracking.
// Nep: de Nuxt/H3-laag (routeHarness uit helpers/server), $fetch naar Matomo
// en useRuntimeConfig met een ingevulde Matomo-configuratie.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeHarness } from "../helpers/server";

const MATOMO_URL = "https://analytics.example.test/";

function matomoConfig() {
  return {
    url: MATOMO_URL,
    authToken: "test-only",
    trackerUrl: "",
    scriptUrl: "",
  };
}

const fetchMock = vi.fn();
const config = {
  matomo: matomoConfig(),
  public: { matomo: { siteId: "7" } },
};

let harness: ReturnType<typeof routeHarness>;

beforeEach(() => {
  harness = routeHarness();

  vi.stubGlobal("useRuntimeConfig", () => config);
  vi.stubGlobal("$fetch", fetchMock);
  fetchMock.mockReset();
  config.matomo = matomoConfig();
  config.public.matomo.siteId = "7";
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function responseHeader(name: string) {
  return harness.responseHeaders.get(name);
}

// Beide Matomo-routes weigeren met 400 als de URL of het token ontbreekt.
const missingMatomoSettings = [
  { setting: "url" as const },
  { setting: "authToken" as const },
];

describe("Matomo-script", () => {
  async function fetchScript() {
    const script = (await import("../../server/api/profile/script.get"))
      .default;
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
    const proxy = (await import("../../server/api/profile.post")).default;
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
