// Tests voor de belastingtest met veel instanties: het meetscript
// (scripts/stress-instances.mjs) en de hulpfuncties die Artillery per
// virtuele bezoeker aanroept (stress/processor.mjs). Alleen de losse,
// zuivere functies worden getest; er worden geen processen gestart.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parseArgs,
  parseCpuTicks,
  parseKilobytes,
  summarizeReport,
  summarizeSamples,
} from "../../scripts/stress-instances.mjs";
import {
  collectThumbnails,
  pickIssue,
  pickTarget,
} from "../../stress/processor.mjs";

// ---------------------------------------------------------------------------
// Hulpfuncties
// ---------------------------------------------------------------------------

/** De variabelen die Artillery per virtuele bezoeker bijhoudt. */
const artilleryContext = () => ({ vars: {} as Record<string, unknown> });

/** Een HTTP-respons zoals Artillery die aan de processor geeft. */
const response = (body: unknown) => ({
  body: typeof body === "string" ? body : JSON.stringify(body),
});

// ---------------------------------------------------------------------------
// Tests: meetscript
// ---------------------------------------------------------------------------

describe("parseArgs", () => {
  it("gebruikt standaardwaarden zonder opties", () => {
    expect(parseArgs([])).toMatchObject({
      instances: 25,
      basePort: 4100,
      rate: 0.1,
      load: true,
    });
  });

  it("leest getallen, de database en --no-load", () => {
    expect(
      parseArgs([
        "--instances",
        "50",
        "--rate",
        "0.5",
        "--db",
        "/tmp/x.sqlite3",
        "--no-load",
      ]),
    ).toMatchObject({
      instances: 50,
      rate: 0.5,
      db: "/tmp/x.sqlite3",
      load: false,
    });
  });

  it("geeft alleen een verzoek om hulp terug bij --help", () => {
    expect(parseArgs(["--help"])).toEqual({ help: true });
  });

  // Elke regel is ongeldige invoer met een deel van de foutmelding.
  it.each([
    { args: ["--instances", "0"], message: "positief" },
    { args: ["--instances", "2.5"], message: "geheel" },
    { args: ["--db"], message: "pad" },
    { args: ["--onbekend"], message: "Onbekende optie" },
  ])("weigert $args met een melding over '$message'", ({ args, message }) => {
    expect(() => parseArgs(args)).toThrow(message);
  });
});

describe("parseKilobytes", () => {
  const smapsRollup = "Rss:  182192 kB\nPss:  150000 kB\nPss_Anon: 120000 kB\n";

  it("geeft een veld uit /proc/<pid>/smaps_rollup in bytes", () => {
    expect(parseKilobytes(smapsRollup, "Pss")).toBe(150000 * 1024);
  });

  it("geeft 0 voor een ontbrekend veld", () => {
    expect(parseKilobytes(smapsRollup, "Swap")).toBe(0);
  });
});

describe("parseCpuTicks", () => {
  it("telt user- en systeemtijd op, ook met spaties en haakjes in de procesnaam", () => {
    // In /proc/<pid>/stat zijn velden 14 (utime, 150) en 15 (stime, 50) de CPU-tijd.
    const stat =
      "4242 (node (main) x) S 1 2 3 4 5 6 7 8 9 10 150 50 0 0 20 0 11 0";
    expect(parseCpuTicks(stat)).toBe(150 + 50);
  });
});

describe("summarizeSamples", () => {
  const TICKS_PER_SECOND = 100;

  it("vat geheugen en CPU over alle instanties samen", () => {
    // Twee instanties, twee metingen met 2 seconden ertussen.
    const samples = [
      {
        time: 0,
        processes: [
          { memory: 100, ticks: 0 },
          { memory: 200, ticks: 0 },
        ],
      },
      {
        time: 2000,
        processes: [
          { memory: 150, ticks: 100 },
          { memory: 250, ticks: 100 },
        ],
      },
    ];
    // Geheugen in totaal: 300 en daarna 400.
    // CPU: elke instantie gebruikte 100 ticks = 1 s in 2 s = 50%; samen 100%.
    expect(summarizeSamples(samples, TICKS_PER_SECOND)).toEqual({
      memoryTotalAverage: 350,
      memoryTotalPeak: 400,
      cpuPercentAverage: 100,
      cpuPercentPeak: 100,
    });
  });

  it("geeft nullen zonder metingen", () => {
    expect(summarizeSamples([], TICKS_PER_SECOND)).toEqual({
      memoryTotalAverage: 0,
      memoryTotalPeak: 0,
      cpuPercentAverage: 0,
      cpuPercentPeak: 0,
    });
  });
});

describe("summarizeReport", () => {
  it("vat een Artillery-rapport samen", () => {
    const report = {
      aggregate: {
        counters: {
          "http.requests": 10,
          "http.codes.200": 9,
          "http.codes.500": 1,
          "errors.ETIMEDOUT": 2,
          "errors.ECONNREFUSED": 1,
          "vusers.failed": 3,
        },
        rates: { "http.request_rate": 5 },
        summaries: {
          "http.response_time": { median: 10, p95: 50, p99: 80, max: 90 },
        },
      },
    };
    expect(summarizeReport(report)).toEqual({
      requests: 10,
      requestRate: 5,
      codes: { 200: 9, 500: 1 },
      errors: 2 + 1, // alle errors.*-tellers samen
      vusersFailed: 3,
      responseTime: { median: 10, p95: 50, p99: 80, max: 90 },
    });
  });

  it("telt 0 verzoeken in een leeg rapport", () => {
    expect(summarizeReport({}).requests).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Tests: Artillery-processor
// ---------------------------------------------------------------------------

describe("Artillery-processor", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("pickTarget", () => {
    it("kiest een doel uit TARGETS, zonder slash aan het eind", () => {
      vi.stubEnv("TARGETS", "http://a:1/, http://b:2");
      // 0.9 valt in de tweede helft en kiest dus het tweede doel.
      vi.spyOn(Math, "random").mockReturnValue(0.9);
      const context = artilleryContext();
      const done = vi.fn();
      pickTarget(context, null, done);
      expect(context.vars.baseUrl).toBe("http://b:2");
      expect(done).toHaveBeenCalledWith();
    });

    it("meldt een fout als TARGETS leeg is", () => {
      vi.stubEnv("TARGETS", "");
      const done = vi.fn();
      pickTarget(artilleryContext(), null, done);
      expect(done).toHaveBeenCalledWith(expect.any(Error));
    });
  });

  describe("pickIssue", () => {
    it("kiest een onderwerp uit de lijst", () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      const context = artilleryContext();
      const next = vi.fn();
      pickIssue(null, response([{ id: 7, slug: "brug" }]), context, null, next);
      expect(context.vars).toEqual({ issueId: 7, issueSlug: "brug" });
      expect(next).toHaveBeenCalled();
    });

    it("gebruikt onderwerp 0 als de respons geen JSON is", () => {
      const context = artilleryContext();
      const next = vi.fn();
      pickIssue(null, response("geen json"), context, null, next);
      expect(context.vars).toEqual({ issueId: 0, issueSlug: 0 });
      expect(next).toHaveBeenCalled();
    });
  });

  describe("collectThumbnails", () => {
    it("verzamelt thumbnail-URL's van zoekresultaten met een afbeelding", () => {
      const context = artilleryContext();
      const body = {
        items: [{ imageUrl: "/api/issues/1/image?v=abc" }, { imageUrl: null }],
      };
      collectThumbnails(null, response(body), context, null, vi.fn());
      expect(context.vars.thumbnails).toEqual([
        "/api/issues/1/image?v=abc&width=300&height=300",
      ]);
    });

    it("verzamelt niets als de respons geen resultaten bevat", () => {
      const context = artilleryContext();
      collectThumbnails(null, response({}), context, null, vi.fn());
      expect(context.vars.thumbnails).toEqual([]);
    });
  });
});
