import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, openSync, closeSync, rmSync, rmdirSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";


const root = process.cwd();
const scratch = resolve(root, ".superpowers/mobile-gate");
const project = "construlink-mobile-gate";
const lock = join(tmpdir(), `${project}.lock`);
const supabase = resolve(root, "node_modules/supabase/dist/supabase.js");
const playwright = resolve(root, "node_modules/@playwright/test/cli.js");
const defaultFiles = [
  "mobile-complete", "mobile-regressions", "accessibility", "avisos", "conta",
  "design-corrections", "diario", "documentos-cotacoes", "expense-regressions", "expenses",
  "foundation", "launcher", "mobile-cards", "medicao", "obra-e-pessoas", "offline-queue",
  "pwa", "receipt-gallery", "receipt-scanner", "reports", "sharing", "summary",
  "transparency", "work-lifecycle", "mobile-navigation",
].map((name) => `e2e/${name}.spec.ts`);
const run = (bin, args, options = {}) => execFileSync(bin, args, { cwd: root, windowsHide: true, stdio: "inherit", ...options });
mkdirSync(scratch, { recursive: true });
// Same fixed loopback ports across checkouts: reject concurrent gate runs.
try { mkdirSync(lock); } catch { throw new Error(`Another mobile gate owns ${lock}. Do not run gates concurrently.`); }
let started = false;
const log = openSync(join(scratch, "supabase.log"), "w", 0o600);
try {
  const running = run("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8", stdio: "pipe" });
  if (running.split(/\r?\n/).some((name) => name.endsWith(`_${project}`))) throw new Error("Mobile stack already running; refusing to adopt another process's stack");
  const dbRoot = join(scratch, "supabase");
  mkdirSync(join(dbRoot, "migrations"), { recursive: true });
  const originalConfig = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (originalConfig.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1] !== "construlink-local-20260928-a83d") {
    throw new Error("Unexpected source project ID; refusing to prepare or reset a database");
  }
  const config = originalConfig
    .replace('project_id = "construlink-local-20260928-a83d"', `project_id = "${project}"`)
    .replace(/563(\d{2})/g, "585$1");
  writeFileSync(join(dbRoot, "config.toml"), config);
  writeFileSync(join(dbRoot, "seed.sql"), readFileSync(resolve(root, "supabase/seed.sql")));
  for (const file of readdirSync(join(dbRoot, "migrations"))) {
    if (file.endsWith(".sql")) rmSync(join(dbRoot, "migrations", file));
  }
  for (const file of readdirSync(resolve(root, "supabase/migrations"))) {
    if (file.endsWith(".sql")) writeFileSync(join(dbRoot, "migrations", file), readFileSync(resolve(root, "supabase/migrations", file)));
  }
  console.log("Starting exclusive mobile stack (local ports 585xx)...");
  const excluded = ["realtime", "studio", "postgres-meta", "logflare", "vector", "supavisor", "imgproxy"];
  
  run(process.execPath, [supabase, "start", "--workdir", scratch, "--exclude", excluded.join(",")], { stdio: ["ignore", log, log] });
  started = true;
  // Reset only the stack created above, never the shared local project.
  run(process.execPath, [supabase, "db", "reset", "--local", "--workdir", scratch], { stdio: ["ignore", log, log] });
  const env = { ...process.env, CONSTRULINK_E2E_CONFIG: "valid", CONSTRULINK_E2E_NAVIGATION_ISOLATED: "0", CONSTRULINK_E2E_MOBILE_ISOLATED: "1", CONSTRULINK_E2E_PORT: "3121" };
  const files = process.env.CONSTRULINK_MOBILE_FILES?.split(",") ?? defaultFiles;
  const runSuite = (suiteFiles, engine) => run(process.execPath,
    [playwright, "test", ...suiteFiles, "-c", "playwright.mobile.config.ts", "--reporter=line", ...(process.env.CONSTRULINK_MOBILE_GREP ? ["--grep", process.env.CONSTRULINK_MOBILE_GREP] : [])],
    { env: { ...env, CONSTRULINK_MOBILE_ENGINE: engine } });
  runSuite(files, process.env.CONSTRULINK_MOBILE_ENGINE ?? "chromium");
  if (!process.env.CONSTRULINK_MOBILE_ENGINE && (!process.env.CONSTRULINK_MOBILE_FILES || process.env.CONSTRULINK_MOBILE_WITH_WEBKIT === "1")) {
    runSuite(defaultFiles, "webkit");
  }

} finally {
  try {
    if (started) run(process.execPath, [supabase, "stop", "--project-id", project], { stdio: ["ignore", log, log] });
  } finally {
    closeSync(log);
    rmdirSync(lock);
  }
}
