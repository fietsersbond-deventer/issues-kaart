// Controle van de Matomo-configuratie bij de start.
// Mocks: useRuntimeConfig, met een ingevulde Matomo-configuratie.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const MATOMO_URL = "https://analytics.example.test/";
const config = {
  matomo: { url: MATOMO_URL, authToken: "test-only" },
  public: { matomo: { siteId: "7" } },
};

beforeEach(() => {
  config.public.matomo.siteId = "7";
  vi.stubGlobal("useRuntimeConfig", () => config);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
      await import("../../server/plugins/check-matomo-config");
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
    const plugin = (await import("../../server/plugins/check-matomo-config"))
      .default as unknown as () => void;

    plugin();

    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("NUXT_PUBLIC_MATOMO_SITE_ID"),
    );
  });
});
