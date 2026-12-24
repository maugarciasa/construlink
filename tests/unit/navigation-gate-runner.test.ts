import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import baseline from "../../docs/validation/navigation-benchmark.json";

const state = vi.hoisted(() => ({ root: "", exec: vi.fn(), failFull: false, failTypes: false }));
vi.mock("node:child_process", () => ({ execFileSync: state.exec }));
vi.mock("node:os", () => ({ tmpdir: () => state.root }));

const generated = "export type Database = {}\n";
const calls = () => state.exec.mock.calls.map((call) => call[1] as string[]);
const has = (value: string) => calls().some((args) => args.includes(value));

beforeEach(() => {
  vi.resetModules();
  state.exec.mockReset();
  state.failFull = false;
  state.failTypes = false;
  // resolve(): sem TEMP/TMP (comum no WSL) o fallback "." viraria um caminho relativo e quebraria o teste.
  state.root = mkdtempSync(join(resolve(process.env.TEMP ?? process.env.TMP ?? "."), "construlink-gate-test-"));
  vi.spyOn(process, "cwd").mockReturnValue(state.root);
  vi.stubEnv("CONSTRULINK_GATE_FULL", "");
  vi.stubEnv("CONSTRULINK_GATE_WRITE_TYPES", "");
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.stubEnv("CONSTRULINK_AI_MODEL", "test-model");
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  vi.stubEnv("CONSTRULINK_OPENROUTER_MODEL", "test-model");
  for (const path of ["supabase/migrations", "supabase/tests", "src/types", "docs/validation"]) {
    mkdirSync(join(state.root, path), { recursive: true });
  }
  writeFileSync(join(state.root, "supabase/config.toml"), 'project_id = "construlink-local-20260928-a83d"\nport = 56321\n');
  writeFileSync(join(state.root, "supabase/seed.sql"), "");
  writeFileSync(join(state.root, "src/types/database.generated.ts"), generated);
  writeFileSync(join(state.root, "docs/validation/navigation-benchmark.json"), JSON.stringify(baseline));
  state.exec.mockImplementation((_bin: string, args: string[]) => {
    if (args[0] === "ps") return "";
    if (args.includes("gen")) {
      if (state.failTypes) return "not valid types";
      return generated;
    }
    if (args.includes("playwright.performance.config.ts")) {
      const scratch = join(state.root, ".superpowers/navigation-gate");
      const suites = ["loading", "mobile", "security", "performance", "csp"].map((name) => ({
        file: `navigation-${name}.spec.ts`,
        specs: [{ tests: [{ status: "expected", results: [{ status: "passed" }] }] }],
      }));
      writeFileSync(join(scratch, "report.json"), JSON.stringify({ suites, errors: [] }));
      writeFileSync(join(scratch, "measurements.json"), JSON.stringify({ summary: baseline.after }));
    }
    if (args.includes("playwright.config.ts") && state.failFull) throw new Error("full suite failed");
    return "";
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(state.root, { recursive: true, force: true });
});

it("leaves type generation and full E2E out of the default gate", async () => {
  await import("../../scripts/navigation-gate.mjs");
  expect(has("gen")).toBe(false);
  expect(has("playwright.config.ts")).toBe(false);
  expect(calls().find((args) => args.includes("start"))?.join(" ")).toContain("mailpit");
});

it("checks types and runs complete E2E inside the isolated gate", async () => {
  vi.stubEnv("CONSTRULINK_GATE_FULL", "1");
  await import("../../scripts/navigation-gate.mjs");
  expect(has("gen")).toBe(true);
  expect(has("playwright.config.ts")).toBe(true);
  const fullRun = state.exec.mock.calls.find((call) => (call[1] as string[]).includes("playwright.config.ts"));
  expect(fullRun?.[2].env).toMatchObject({ OPENAI_API_KEY: "", CONSTRULINK_AI_MODEL: "", OPENROUTER_API_KEY: "", CONSTRULINK_OPENROUTER_MODEL: "" });
  expect(calls().find((args) => args.includes("start"))?.join(" ")).not.toContain("mailpit");
  const fullIndex = calls().findIndex((args) => args.includes("playwright.config.ts"));
  const stopIndex = calls().findIndex((args) => args.includes("stop"));
  expect(stopIndex).toBeGreaterThan(fullIndex);
});

it("rejects type drift without replacing the versioned file", async () => {
  vi.stubEnv("CONSTRULINK_GATE_FULL", "1");
  writeFileSync(join(state.root, "src/types/database.generated.ts"), "previous types");
  await expect(import("../../scripts/navigation-gate.mjs")).rejects.toThrow(/types|Types/);
  expect(readFileSync(join(state.root, "src/types/database.generated.ts"), "utf8")).toBe("previous types");
  expect(has("stop")).toBe(true);
});

it("accepts an equivalent Windows checkout without rewriting CRLF types", async () => {
  vi.stubEnv("CONSTRULINK_GATE_FULL", "1");
  const windowsTypes = generated.replaceAll("\n", "\r\n");
  writeFileSync(join(state.root, "src/types/database.generated.ts"), windowsTypes);
  await import("../../scripts/navigation-gate.mjs");
  expect(readFileSync(join(state.root, "src/types/database.generated.ts"), "utf8")).toBe(windowsTypes);
  expect(has("playwright.config.ts")).toBe(true);
});

it("writes valid generated types only when explicitly selected", async () => {
  vi.stubEnv("CONSTRULINK_GATE_FULL", "1");
  vi.stubEnv("CONSTRULINK_GATE_WRITE_TYPES", "1");
  writeFileSync(join(state.root, "src/types/database.generated.ts"), "previous types");
  await import("../../scripts/navigation-gate.mjs");
  expect(readFileSync(join(state.root, "src/types/database.generated.ts"), "utf8")).toBe(generated);
});

it("rejects malformed type output and still releases its stack and lock", async () => {
  vi.stubEnv("CONSTRULINK_GATE_FULL", "1");
  state.failTypes = true;
  await expect(import("../../scripts/navigation-gate.mjs")).rejects.toThrow(/types|Types/);
  expect(has("stop")).toBe(true);
  expect(existsSync(join(state.root, "construlink-navigation-gate.lock"))).toBe(false);
});

it("propagates a full E2E failure and cleans up", async () => {
  vi.stubEnv("CONSTRULINK_GATE_FULL", "1");
  state.failFull = true;
  await expect(import("../../scripts/navigation-gate.mjs")).rejects.toThrow("full suite failed");
  expect(has("stop")).toBe(true);
  expect(existsSync(join(state.root, "construlink-navigation-gate.lock"))).toBe(false);
});

it("refuses writing types without full validation", async () => {
  vi.stubEnv("CONSTRULINK_GATE_WRITE_TYPES", "1");
  await expect(import("../../scripts/navigation-gate.mjs")).rejects.toThrow(/full/i);
  expect(state.exec).not.toHaveBeenCalled();
});

it("takes over the lock of a gate that was killed and stops what it left running", async () => {
  const lock = join(state.root, "construlink-navigation-gate.lock");
  mkdirSync(lock);
  writeFileSync(join(lock, "pid"), "999999999");
  vi.spyOn(process, "kill").mockImplementation(() => { throw Object.assign(new Error("gone"), { code: "ESRCH" }); });
  await import("../../scripts/navigation-gate.mjs");
  expect(calls().findIndex((args) => args.includes("stop"))).toBeLessThan(calls().findIndex((args) => args.includes("start")));
  expect(existsSync(lock)).toBe(false);
});

it.each([["alive", String(process.pid)], ["unknown", null]])("never touches the lock of an owner that is %s", async (_case, pid) => {
  const lock = join(state.root, "construlink-navigation-gate.lock");
  mkdirSync(lock);
  if (pid) writeFileSync(join(lock, "pid"), pid);
  await expect(import("../../scripts/navigation-gate.mjs")).rejects.toThrow(/Another navigation gate/);
  expect(state.exec).not.toHaveBeenCalled();
  expect(existsSync(lock)).toBe(true);
});
