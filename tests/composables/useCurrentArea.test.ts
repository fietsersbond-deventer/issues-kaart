// @vitest-environment jsdom
//
// Het gebied van deze instantie.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { vueGlobals } from "../helpers/vue";
import { useCurrentArea } from "../../app/composables/useCurrentArea";

/** Ingesteld middelpunt en zoomniveau (runtime-config). */
const CONFIG_CENTER = [6, 52];

const CONFIG_ZOOM = 10;

beforeEach(() => {
  vueGlobals();
  vi.stubGlobal("useRuntimeConfig", () => ({
    public: {
      map: {
        centerLon: String(CONFIG_CENTER[0]),
        centerLat: String(CONFIG_CENTER[1]),
        initialZoom: String(CONFIG_ZOOM),
      },
    },
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Gebied van deze instantie (useCurrentArea)", () => {
  // In jsdom is de hostnaam localhost. Het centrum van Deventer ligt rond
  // 6,16° oost en 52,25° noord.
  const DEVENTER = { lon: 6.16, lat: 52.25 };

  it("behandelt localhost als de instantie Deventer", () => {
    expect(useCurrentArea().hostname).toBe("deventer.kaart.fietsersbond.nl");
  });

  it("geeft het gebied als (multi)polygoon", () => {
    expect(useCurrentArea().area?.geometry.type).toMatch(/Polygon/);
  });

  it("geeft een omsluitende rechthoek om Deventer", () => {
    const [west, south, east, north] = useCurrentArea().bbox!;
    expect(west).toBeLessThan(DEVENTER.lon);
    expect(east).toBeGreaterThan(DEVENTER.lon);
    expect(south).toBeLessThan(DEVENTER.lat);
    expect(north).toBeGreaterThan(DEVENTER.lat);
  });
});
