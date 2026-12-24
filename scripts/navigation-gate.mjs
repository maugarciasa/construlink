import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync, openSync, closeSync, rmSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { validateNavigationGate } from "./navigation-gate-validation.ts";

const root = process.cwd();
const fullValidation = process.env.CONSTRULINK_GATE_FULL === "1";
const writeTypes = process.env.CONSTRULINK_GATE_WRITE_TYPES === "1";
if (writeTypes && !fullValidation) throw new Error("Writing types requires full isolated validation");
const scratch = resolve(root, ".superpowers/navigation-gate");
const project = "construlink-navigation-gate";
const lock = join(tmpdir(), `${project}.lock`);
const supabase = resolve(root, "node_modules/supabase/dist/supabase.js");
const playwright = resolve(root, "node_modules/@playwright/test/cli.js");
const run = (bin, args, options = {}) => execFileSync(bin, args, { cwd: root, windowsHide: true, stdio: "inherit", ...options });
mkdirSync(scratch, { recursive: true });
// Same fixed loopback ports across checkouts: reject concurrent gate runs.
const lockPid = join(lock, "pid");
// A gate killed mid-run (closed session, reboot) never reaches its cleanup: only its dead pid tells that apart from a live one.
function ownerIsDead() {
  let pid;
  try { pid = Number(readFileSync(lockPid, "utf8")); } catch { return false; }
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return false; } catch (error) { return error.code === "ESRCH"; }
}
let abandoned = false;
try { mkdirSync(lock); } catch {
  if (!ownerIsDead()) throw new Error(`Another navigation gate owns ${lock}. Do not run gates concurrently.`);
  abandoned = true;
  rmSync(lock, { recursive: true });
  mkdirSync(lock);
}
writeFileSync(lockPid, String(process.pid));
let started = false;
const log = openSync(join(scratch, "supabase.log"), "w", 0o600);
try {
  if (abandoned) {
    console.log("Removing what an interrupted gate left behind...");
    run(process.execPath, [supabase, "stop", "--project-id", project, "--no-backup"], { stdio: ["ignore", log, log] });
  }
  const running = run("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8", stdio: "pipe" });
  if (running.split(/\r?\n/).some((name) => name.endsWith(`_${project}`))) throw new Error("Navigation stack already running; refusing to adopt another process's stack");
  const dbRoot = join(scratch, "supabase");
  mkdirSync(join(dbRoot, "migrations"), { recursive: true });
  const originalConfig = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (originalConfig.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1] !== "construlink-local-20260928-a83d") {
    throw new Error("Unexpected source project ID; refusing to prepare or reset a database");
  }
  const config = originalConfig
    .replace('project_id = "construlink-local-20260928-a83d"', `project_id = "${project}"`)
    .replace(/563(\d{2})/g, "574$1");
  writeFileSync(join(dbRoot, "config.toml"), config);
  writeFileSync(join(dbRoot, "seed.sql"), readFileSync(resolve(root, "supabase/seed.sql")));
  for (const file of readdirSync(join(dbRoot, "migrations"))) {
    if (file.endsWith(".sql")) rmSync(join(dbRoot, "migrations", file));
  }
  for (const file of readdirSync(resolve(root, "supabase/migrations"))) {
    if (file.endsWith(".sql")) writeFileSync(join(dbRoot, "migrations", file), readFileSync(resolve(root, "supabase/migrations", file)));
  }
  rmSync(join(dbRoot, "tests"), { recursive: true, force: true });
  cpSync(resolve(root, "supabase/tests"), join(dbRoot, "tests"), { recursive: true });
  console.log("Starting exclusive navigation stack (local ports 574xx)...");
  const excluded = ["realtime", "studio", "postgres-meta", "logflare", "vector", "supavisor", "imgproxy"];
  if (!fullValidation) excluded.push("mailpit");
  run(process.execPath, [supabase, "start", "--workdir", scratch, "--exclude", excluded.join(",")], { stdio: ["ignore", log, log] });
  started = true;
  // Reset only the stack created above, never the shared local project.
  run(process.execPath, [supabase, "db", "reset", "--local", "--workdir", scratch], { stdio: ["ignore", log, log] });
  if (fullValidation) {
    const output = run(process.execPath, [supabase, "gen", "types", "typescript", "--local", "--schema", "public", "--workdir", scratch], {
      encoding: "utf8", stdio: ["ignore", "pipe", log],
    });
    if (!output.includes("export type Database")) throw new Error("Invalid generated database types");
    const generated = output.replace(/[ \t]+$/gm, "").replace(/\n*$/, "\n");
    const typesPath = resolve(root, "src/types/database.generated.ts");
    if (writeTypes) writeFileSync(typesPath, generated, "utf8");
    else if (readFileSync(typesPath, "utf8").replace(/\r\n/g, "\n") !== generated) {
      throw new Error("Database types drift: run the isolated full gate with CONSTRULINK_GATE_WRITE_TYPES=1");
    }
  }
  const reportPath = join(scratch, "report.json");
  const measurementsPath = join(scratch, "measurements.json");
  for (const path of [reportPath, measurementsPath]) rmSync(path, { force: true });
  const env = { ...process.env, OPENAI_API_KEY: "", CONSTRULINK_AI_MODEL: "", OPENROUTER_API_KEY: "", CONSTRULINK_OPENROUTER_MODEL: "", CONSTRULINK_E2E_CONFIG: "valid", CONSTRULINK_E2E_NAVIGATION_ISOLATED: "1", CONSTRULINK_E2E_PORT: "3107", CONSTRULINK_E2E_REUSE_BUILD: "0", CONSTRULINK_NAVIGATION_BENCHMARK: "1", CONSTRULINK_TEST_LATENCY_MS: "220", CONSTRULINK_NAVIGATION_MEASUREMENTS: measurementsPath, PLAYWRIGHT_JSON_OUTPUT_NAME: reportPath };
  run(process.execPath, [playwright, "install", "chromium"], { env });
  run(process.execPath, [playwright, "test", "-c", "playwright.performance.config.ts", "--reporter=line,json", "--retries=0", `--output=${join(scratch, "artifacts")}`], { env });
  validateNavigationGate(JSON.parse(readFileSync(reportPath, "utf8")), JSON.parse(readFileSync(measurementsPath, "utf8")), JSON.parse(readFileSync(resolve(root, "docs/validation/navigation-benchmark.json"), "utf8")).after);
  console.log("Navigation gate passed: five tests, no skips/retries, all five routes within budgets.");
  // Same throwaway stack, after the benchmark so test data never skews it: pgTAP and service integration on every merge.
  run(process.execPath, [supabase, "test", "db", "--local", "--workdir", scratch], { stdio: "inherit" });
  // Integration plus unit with the coverage floors of vitest.coverage.config.ts: a drop in coverage blocks the merge too.
  run(process.execPath, [resolve(root, "node_modules/vitest/vitest.mjs"), "run", "--config", "vitest.coverage.config.ts", "--no-file-parallelism", "--testTimeout=30000", "--hookTimeout=60000", "--coverage"], { env });
  console.log("Database gate passed: pgTAP, integration tests and coverage floors on the isolated stack.");
  if (fullValidation) {
    run(process.execPath, [playwright, "test", "-c", "playwright.config.ts", "--retries=0", "--reporter=line"], {
      env: { ...env, CONSTRULINK_NAVIGATION_BENCHMARK: "0", CONSTRULINK_E2E_REUSE_BUILD: "0" },
    });
    console.log("Full isolated validation passed: database types and complete E2E.");
  }
} finally {
  try {
    if (started) run(process.execPath, [supabase, "stop", "--project-id", project], { stdio: ["ignore", log, log] });
  } finally {
    closeSync(log);
    rmSync(lock, { recursive: true });
  }
}
