import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parseArgs,
  parseCpuTicks,
  parseKilobytes,
  summarizeReport,
  summarizeSamples,
} from "../scripts/stress-instances.mjs";
import {
  collectThumbnails,
  pickIssue,
  pickTarget,
} from "../stress/processor.mjs";

describe("stress-instances options", () => {
  it("uses defaults without arguments", () => {
    expect(parseArgs([])).toMatchObject({
      instances: 25,
      basePort: 4100,
      rate: 0.1,
      load: true,
    });
  });

  it("reads numeric options, the database and --no-load", () => {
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

  it("rejects invalid input", () => {
    expect(() => parseArgs(["--instances", "0"])).toThrow("positief");
    expect(() => parseArgs(["--instances", "2.5"])).toThrow("geheel");
    expect(() => parseArgs(["--db"])).toThrow("pad");
    expect(() => parseArgs(["--onbekend"])).toThrow("Onbekende optie");
  });

  it("returns help", () => {
    expect(parseArgs(["--help"])).toEqual({ help: true });
  });
});

describe("process sampling", () => {
  it("reads a field in kB from /proc/<pid>/smaps_rollup", () => {
    const rollup = "Rss:  182192 kB\nPss:  150000 kB\nPss_Anon: 120000 kB\n";
    expect(parseKilobytes(rollup, "Pss")).toBe(150000 * 1024);
    expect(parseKilobytes(rollup, "Swap")).toBe(0);
  });

  it("reads user and system ticks, also with spaces in the process name", () => {
    const stat =
      "4242 (node (main) x) S 1 2 3 4 5 6 7 8 9 10 150 50 0 0 20 0 11 0";
    expect(parseCpuTicks(stat)).toBe(200);
  });

  it("summarizes memory and CPU over all instances", () => {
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
    expect(summarizeSamples(samples, 100)).toEqual({
      memoryTotalAverage: 350,
      memoryTotalPeak: 400,
      cpuPercentAverage: 100,
      cpuPercentPeak: 100,
    });
    expect(summarizeSamples([], 100)).toEqual({
      memoryTotalAverage: 0,
      memoryTotalPeak: 0,
      cpuPercentAverage: 0,
      cpuPercentPeak: 0,
    });
  });

  it("summarizes an Artillery report", () => {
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
      errors: 3,
      vusersFailed: 3,
      responseTime: { median: 10, p95: 50, p99: 80, max: 90 },
    });
    expect(summarizeReport({}).requests).toBe(0);
  });
});

describe("artillery processor", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("picks one of the targets without trailing slash", () => {
    vi.stubEnv("TARGETS", "http://a:1/, http://b:2");
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    const context = { vars: {} as Record<string, unknown> };
    const done = vi.fn();
    pickTarget(context, null, done);
    expect(context.vars.baseUrl).toBe("http://b:2");
    expect(done).toHaveBeenCalledWith();
  });

  it("fails without targets", () => {
    vi.stubEnv("TARGETS", "");
    const done = vi.fn();
    pickTarget({ vars: {} }, null, done);
    expect(done.mock.calls[0]![0]).toBeInstanceOf(Error);
  });

  it("picks a random issue and falls back to 0", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const context = { vars: {} as Record<string, unknown> };
    const next = vi.fn();
    pickIssue(null, { body: '[{"id":7,"slug":"brug"}]' }, context, null, next);
    expect(context.vars).toEqual({ issueId: 7, issueSlug: "brug" });
    pickIssue(null, { body: "geen json" }, context, null, next);
    expect(context.vars).toEqual({ issueId: 0, issueSlug: 0 });
    expect(next).toHaveBeenCalledTimes(2);
  });

  it("collects thumbnail URLs of search results", () => {
    const context = { vars: {} as Record<string, unknown> };
    const body = JSON.stringify({
      items: [{ imageUrl: "/api/issues/1/image?v=abc" }, { imageUrl: null }],
    });
    collectThumbnails(null, { body }, context, null, vi.fn());
    expect(context.vars.thumbnails).toEqual([
      "/api/issues/1/image?v=abc&width=300&height=300",
    ]);
    collectThumbnails(null, { body: "{}" }, context, null, vi.fn());
    expect(context.vars.thumbnails).toEqual([]);
  });
});
