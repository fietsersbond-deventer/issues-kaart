// Tests voor het beheerscript `pnpm gebieden` (scripts/gebieden.ts), dat de
// gebieden van andere kaartinstanties in app/assets/gebieden.geojson beheert.
//
// Gemockt zijn:
// - node:fs: readFileSync geeft het "opgeslagen" bestand (standaard zonder
//   gebieden), writeFileSync onthoudt wat het script wegschrijft;
// - fetch: de PDOK-dienst met gemeentegrenzen, geeft standaard alleen Deventer;
// - console.log: vangt de uitvoer op.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../../scripts/gebieden";

const disk = vi.hoisted(() => ({
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
}));
vi.mock("node:fs", () => disk);

// ---------------------------------------------------------------------------
// Testdata
// ---------------------------------------------------------------------------

/** Gemeente Deventer van PDOK, met een coördinaat van 7 decimalen. */
const deventer = {
  type: "Feature",
  properties: { statnaam: "Deventer" },
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [6.1234567, 52],
        [7, 52],
        [7, 53],
        [6.1234567, 52],
      ],
    ],
  },
};

const area = { name: "Area", areaUrl: "https://example.test" };
const otherArea = { name: "Other", areaUrl: "https://other.test" };

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

const fetch = vi.fn();

/** Zet het gebiedenbestand dat het script inleest. */
function storeAreas(features: unknown[]) {
  disk.readFileSync.mockReturnValue(
    JSON.stringify({ type: "FeatureCollection", features }),
  );
}

/** De gebieden die het script als laatste wegschreef. */
function writtenAreas() {
  const lastWrite = disk.writeFileSync.mock.calls.at(-1)!;
  return JSON.parse(lastWrite[1]).features;
}

beforeEach(() => {
  storeAreas([]);
  disk.writeFileSync.mockReset();
  fetch.mockReset();
  fetch.mockResolvedValue({
    ok: true,
    json: async () => ({ features: [deventer] }),
  });
  vi.stubGlobal("fetch", fetch);
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("gebieden add", () => {
  it("slaat de gemeente op als MultiPolygon met de opgegeven naam en URL", async () => {
    await main(["add", "https://example.test", "Deventer", "--name", "Area"]);
    expect(writtenAreas()).toEqual([
      expect.objectContaining({
        properties: { name: "Area", areaUrl: "https://example.test/" },
        geometry: expect.objectContaining({ type: "MultiPolygon" }),
      }),
    ]);
  });

  it("rondt coördinaten af op 5 decimalen", async () => {
    await main(["add", "https://example.test", "Deventer"]);
    const [polygon] = writtenAreas()[0].geometry.coordinates;
    expect(polygon[0][0]).toEqual([6.12346, 52]);
  });

  it("vervangt een bestaand gebied met dezelfde naam", async () => {
    storeAreas([{ properties: area }]);
    await main(["add", "https://changed.test", "Deventer", "--name", "Area"]);
    expect(writtenAreas()).toEqual([
      expect.objectContaining({
        properties: { name: "Area", areaUrl: "https://changed.test/" },
      }),
    ]);
  });

  it("stelt een gemeente voor bij een verkeerd gespelde naam", async () => {
    await expect(
      main(["add", "https://example.test", "Deventerr"]),
    ).rejects.toThrow("Bedoel je: Deventer");
    expect(disk.writeFileSync).not.toHaveBeenCalled();
  });
});

describe("gebieden list", () => {
  it("toont de URL van elk gebied", async () => {
    storeAreas([{ properties: area }, { properties: otherArea }]);
    await main(["list"]);
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining("https://example.test"),
    );
    expect(console.log).toHaveBeenCalledWith(
      expect.stringContaining("https://other.test"),
    );
  });
});

describe("gebieden remove", () => {
  it("verwijdert alleen het genoemde gebied", async () => {
    storeAreas([{ properties: area }, { properties: otherArea }]);
    await main(["remove", "Area"]);
    expect(writtenAreas()).toEqual([{ properties: otherArea }]);
  });

  it("meldt een onbekend gebied en schrijft niets weg", async () => {
    storeAreas([{ properties: area }]);
    await expect(main(["remove", "missing"])).rejects.toThrow("niet gevonden");
    expect(disk.writeFileSync).not.toHaveBeenCalled();
  });
});

describe("gebieden gemeenten", () => {
  it("toont gemeenten waarvan de naam de zoekterm bevat, ongeacht hoofdletters", async () => {
    await main(["gemeenten", "DEVENT"]);
    expect(console.log).toHaveBeenCalledWith("Deventer");
  });

  it("meldt een foutstatus van PDOK", async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 503 });
    await expect(main(["gemeenten"])).rejects.toThrow("PDOK gaf 503");
  });
});
