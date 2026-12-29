import { spawn, execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  createWriteStream,
  symlinkSync,
} from "node:fs";
import { createServer } from "node:net";
import { cpus, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "dotenv";

/**
 * Meet hoeveel instanties van de app één server aankan (issue 152).
 *
 * Start N productie-instanties van .output/server/index.mjs, elk met een eigen
 * kopie van de database, poort en werkmap (voor de responsecache), zoals onder
 * PM2 in productie. Meet het geheugen in rust en belast daarna alle instanties
 * tegelijk met stress/bezoekers.yml (Artillery in Docker), terwijl geheugen en
 * CPU per proces worden bemonsterd. Alleen Linux: leest /proc.
 */

const defaults = {
  instances: 25,
  basePort: 4100,
  rate: 0.1,
  duration: 180,
  idle: 20,
  load: true,
  db: undefined,
};

const help = `Gebruik: node scripts/stress-instances.mjs [opties]

  --instances <n>   aantal instanties (standaard ${defaults.instances})
  --base-port <n>   eerste poort (standaard ${defaults.basePort})
  --rate <n>        nieuwe bezoekers per seconde per instantie (standaard ${defaults.rate})
  --duration <s>    duur van de belasting (standaard ${defaults.duration})
  --idle <s>        wachttijd vóór de rustmeting (standaard ${defaults.idle})
  --db <pad>        brondatabase (standaard NUXT_DB_PATH uit .env)
  --no-load         alleen geheugen in rust meten, zonder Artillery
`;

/** Leest de opdrachtregelopties. */
export function parseArgs(argv) {
  const options = { ...defaults };
  const numeric = {
    "--instances": "instances",
    "--base-port": "basePort",
    "--rate": "rate",
    "--duration": "duration",
    "--idle": "idle",
  };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") return { help: true };
    if (arg === "--no-load") {
      options.load = false;
    } else if (arg === "--db") {
      options.db = argv[++index];
      if (!options.db) throw new Error("--db vereist een pad.");
    } else if (arg in numeric) {
      const value = Number(argv[++index]);
      if (!Number.isFinite(value) || value <= 0)
        throw new Error(`${arg} vereist een positief getal.`);
      options[numeric[arg]] = value;
    } else {
      throw new Error(`Onbekende optie: ${arg}`);
    }
  }
  if (!Number.isInteger(options.instances))
    throw new Error("--instances moet een geheel getal zijn.");
  return options;
}

/** Waarde van een veld in kB (zoals in /proc/<pid>/smaps_rollup) in bytes. */
export function parseKilobytes(text, field) {
  const match = text.match(new RegExp(`^${field}:\\s+(\\d+)\\s+kB`, "m"));
  return match ? Number(match[1]) * 1024 : 0;
}

/** Verbruikte CPU-tijd (user + system) in klokticks uit /proc/<pid>/stat. */
export function parseCpuTicks(stat) {
  // Het tweede veld (procesnaam) kan spaties bevatten; tel vanaf de laatste ")".
  const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
  return Number(fields[11]) + Number(fields[12]);
}

/**
 * Vat monsters samen. Elk monster: { time (ms), processes: [{ memory, ticks }] }.
 * Geheugen is PSS: gedeelde pagina's (zoals het Node-programma) worden over
 * de processen verdeeld, zodat het totaal niet dubbel telt.
 * CPU is in procenten van één kern, opgeteld over alle instanties.
 */
export function summarizeSamples(samples, ticksPerSecond) {
  const totals = samples.map((sample) =>
    sample.processes.reduce((sum, process) => sum + process.memory, 0),
  );
  const cpu = [];
  for (let index = 1; index < samples.length; index++) {
    const previous = samples[index - 1];
    const current = samples[index];
    const seconds = (current.time - previous.time) / 1000;
    if (seconds <= 0) continue;
    const ticks = current.processes.reduce(
      (sum, process, position) =>
        sum +
        Math.max(0, process.ticks - (previous.processes[position]?.ticks ?? 0)),
      0,
    );
    cpu.push((ticks / ticksPerSecond / seconds) * 100);
  }
  const average = (values) =>
    values.length
      ? values.reduce((sum, value) => sum + value, 0) / values.length
      : 0;
  return {
    memoryTotalAverage: average(totals),
    memoryTotalPeak: totals.length ? Math.max(...totals) : 0,
    cpuPercentAverage: average(cpu),
    cpuPercentPeak: cpu.length ? Math.max(...cpu) : 0,
  };
}

/** Haalt de kerncijfers uit een Artillery-rapport (--output). */
export function summarizeReport(report) {
  const { counters = {}, summaries = {}, rates = {} } = report?.aggregate ?? {};
  const responseTime = summaries["http.response_time"] ?? {};
  const codes = Object.fromEntries(
    Object.entries(counters)
      .filter(([key]) => key.startsWith("http.codes."))
      .map(([key, value]) => [key.slice("http.codes.".length), value]),
  );
  const errors = Object.entries(counters)
    .filter(([key]) => key.startsWith("errors."))
    .reduce((sum, [, value]) => sum + value, 0);
  return {
    requests: counters["http.requests"] ?? 0,
    requestRate: rates["http.request_rate"] ?? 0,
    codes,
    errors,
    vusersFailed: counters["vusers.failed"] ?? 0,
    responseTime: {
      median: responseTime.median,
      p95: responseTime.p95,
      p99: responseTime.p99,
      max: responseTime.max,
    },
  };
}

const megabytes = (bytes) => `${Math.round(bytes / 1024 / 1024)} MB`;

function sampleProcesses(pids) {
  return {
    time: Date.now(),
    processes: pids.map((pid) => {
      try {
        return {
          memory: parseKilobytes(
            readFileSync(`/proc/${pid}/smaps_rollup`, "utf8"),
            "Pss",
          ),
          ticks: parseCpuTicks(readFileSync(`/proc/${pid}/stat`, "utf8")),
        };
      } catch {
        return { memory: 0, ticks: 0 };
      }
    }),
  };
}

function memAvailable() {
  const match = readFileSync("/proc/meminfo", "utf8").match(
    /^MemAvailable:\s+(\d+)\s+kB/m,
  );
  return match ? Number(match[1]) * 1024 : 0;
}

function ticksPerSecond() {
  try {
    return (
      Number(execFileSync("getconf", ["CLK_TCK"], { encoding: "utf8" })) || 100
    );
  } catch {
    return 100;
  }
}

function assertPortFree(port) {
  return new Promise((resolvePromise, reject) => {
    const probe = createServer();
    probe.once("error", () =>
      reject(new Error(`Poort ${port} is bezet; kies een andere --base-port.`)),
    );
    probe.listen(port, "127.0.0.1", () => probe.close(resolvePromise));
  });
}

async function waitUntilReady(url, child, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null)
      throw new Error(`Instantie ${url} is gestopt (code ${child.exitCode}).`);
    try {
      const response = await fetch(`${url}/api/categories`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) return;
    } catch {
      // Nog niet klaar.
    }
    await delay(500);
  }
  throw new Error(
    `Instantie ${url} startte niet binnen ${timeoutMs / 1000} s.`,
  );
}

function runArtillery(root, environment) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      "bash",
      [join(root, "stress/artillery.sh"), "instances"],
      {
        cwd: root,
        env: { ...process.env, ...environment },
        stdio: "inherit",
      },
    );
    child.once("error", reject);
    child.once("exit", (code) => resolvePromise(code ?? 1));
  });
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(help);
    return;
  }
  if (process.platform !== "linux")
    throw new Error("Dit script leest /proc en werkt alleen op Linux.");

  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const serverEntry = join(root, ".output/server/index.mjs");
  if (!existsSync(serverEntry))
    throw new Error("Geen build gevonden; voer eerst `pnpm run build` uit.");
  const envPath = join(root, ".env");
  const environment = existsSync(envPath) ? parse(readFileSync(envPath)) : {};
  const sourceDb = options.db ?? environment.NUXT_DB_PATH;
  if (!sourceDb || !existsSync(sourceDb))
    throw new Error(
      "Brondatabase niet gevonden; gebruik --db of NUXT_DB_PATH.",
    );

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const reportsDir = join(root, ".data/stress");
  const workRoot = join(reportsDir, "instances");
  rmSync(workRoot, { recursive: true, force: true });
  mkdirSync(workRoot, { recursive: true });

  // Consistente kopie, ook als de brondatabase in gebruik is (WAL).
  const template = join(workRoot, "template.sqlite3");
  const source = new DatabaseSync(sourceDb, { readOnly: true });
  source.exec(`VACUUM INTO '${template.replaceAll("'", "''")}'`);
  source.close();

  const children = [];
  const cleanup = () => {
    for (const child of children) child.kill("SIGTERM");
  };
  process.once("SIGINT", () => {
    cleanup();
    process.exit(130);
  });
  process.once("SIGTERM", () => {
    cleanup();
    process.exit(143);
  });

  try {
    // Meet nooit per ongeluk een andere server die al op een van de poorten draait.
    for (let index = 0; index < options.instances; index++)
      await assertPortFree(options.basePort + index);
    const urls = [];
    console.log(`Start ${options.instances} instanties...`);
    for (let index = 0; index < options.instances; index++) {
      const port = options.basePort + index;
      const url = `http://127.0.0.1:${port}`;
      const workDir = join(workRoot, String(index + 1));
      // De migratierunner zoekt server/database in de werkmap, zoals na deploy.sh.
      mkdirSync(join(workDir, "server"), { recursive: true });
      symlinkSync(
        join(root, "server/database"),
        join(workDir, "server/database"),
      );
      const dbPath = join(workDir, "app.sqlite3");
      writeFileSync(dbPath, readFileSync(template));
      const log = createWriteStream(join(workDir, "server.log"));
      const child = spawn(process.execPath, [serverEntry], {
        // Eigen werkmap: de responsecache (.data/cache) is per instantie.
        cwd: workDir,
        env: {
          ...process.env,
          ...environment,
          NUXT_DB_PATH: dbPath,
          NUXT_PUBLIC_APP_URL: url,
          HOST: "127.0.0.1",
          PORT: String(port),
          NODE_ENV: "production",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      child.stdout.pipe(log);
      child.stderr.pipe(log);
      children.push(child);
      urls.push(url);
    }
    await Promise.all(
      urls.map((url, index) => waitUntilReady(url, children[index])),
    );

    // Eén bezoek per instantie: in productie draaien processen al langer.
    for (const url of urls)
      for (const route of ["/kaart", "/lijst"])
        await (await fetch(`${url}${route}`)).text();

    console.log(`Wacht ${options.idle} s voor de rustmeting...`);
    await delay(options.idle * 1000);
    const pids = children.map((child) => child.pid);
    const ticks = ticksPerSecond();
    const idleSamples = [sampleProcesses(pids)];
    await delay(2000);
    idleSamples.push(sampleProcesses(pids));
    const idle = summarizeSamples(idleSamples, ticks);

    const summary = {
      date: new Date().toISOString(),
      host: { cpus: cpus().length, totalMemory: totalmem() },
      options: { ...options, db: sourceDb },
      idle: {
        ...idle,
        memoryPerInstance: idle.memoryTotalAverage / options.instances,
        memAvailable: memAvailable(),
      },
    };

    if (options.load) {
      const reportName = `instances-${stamp}-artillery.json`;
      const samples = [sampleProcesses(pids)];
      const timer = setInterval(
        () => samples.push(sampleProcesses(pids)),
        2000,
      );
      const exitCode = await runArtillery(root, {
        TARGETS: urls.join(","),
        ARRIVAL_COUNT: String(
          Math.max(
            1,
            Math.round(options.rate * options.instances * options.duration),
          ),
        ),
        DURATION: String(options.duration),
        REPORT: reportName,
      });
      clearInterval(timer);
      samples.push(sampleProcesses(pids));
      const reportPath = join(reportsDir, reportName);
      summary.load = {
        artilleryExitCode: exitCode,
        ...summarizeSamples(samples, ticks),
        memAvailableAfter: memAvailable(),
        report: existsSync(reportPath)
          ? summarizeReport(JSON.parse(readFileSync(reportPath, "utf8")))
          : null,
      };
    }

    const summaryPath = join(reportsDir, `instances-${stamp}.json`);
    writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`);
    printSummary(summary);
    console.log(`\nSamenvatting: ${summaryPath}`);
  } finally {
    cleanup();
  }
}

function printSummary({ host, options, idle, load }) {
  console.log(
    `\n== ${options.instances} instanties, ${host.cpus} kernen, ${megabytes(host.totalMemory)} RAM ==`,
  );
  console.log(
    `Rust:      ${megabytes(idle.memoryTotalAverage)} totaal, ${megabytes(idle.memoryPerInstance)} per instantie, ${megabytes(idle.memAvailable)} beschikbaar`,
  );
  if (!load) return;
  console.log(
    `Belasting: ${options.rate} bezoekers/s per instantie, ${options.duration} s`,
  );
  console.log(
    `Geheugen:  piek ${megabytes(load.memoryTotalPeak)} totaal, ${megabytes(load.memAvailableAfter)} beschikbaar na afloop`,
  );
  console.log(
    `CPU:       gemiddeld ${Math.round(load.cpuPercentAverage)}%, piek ${Math.round(load.cpuPercentPeak)}% (100% = één kern)`,
  );
  if (load.artilleryExitCode !== 0)
    console.log(
      `Artillery: exitcode ${load.artilleryExitCode} (fout, of drempel voor p95/foutpercentage overschreden)`,
    );
  if (load.report) {
    const { requests, errors, responseTime } = load.report;
    console.log(
      `HTTP:      ${requests} verzoeken, ${errors} fouten, p95 ${responseTime.p95} ms, p99 ${responseTime.p99} ms`,
    );
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
