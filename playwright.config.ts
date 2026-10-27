import { defineConfig, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertLocalE2EUrl, localE2ETarget } from "./e2e/local-target";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env") as typeof import("@next/env");

const validConfiguration = process.env.CONSTRULINK_E2E_CONFIG === "valid";
const e2ePort = Number(process.env.CONSTRULINK_E2E_PORT ?? "3000");
if (!Number.isInteger(e2ePort) || e2ePort < 1 || e2ePort > 65535) {
  throw new Error("CONSTRULINK_E2E_PORT must be a valid TCP port.");
}
const appUrl = `http://localhost:${e2ePort}`;

function localSupabaseEnvironment(): Record<string, string> {
  const root = process.cwd();
  const { projectId, workdir: relativeWorkdir, port, mailPort } = localE2ETarget();
  const workdir = resolve(root, relativeWorkdir);
  loadEnvConfig(root);
  const config = readFileSync(resolve(workdir, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${projectId}"`)) {
    throw new Error("Authenticated E2E requires the isolated Construlink local Supabase project.");
  }

  const cli = resolve(root, "node_modules/supabase/dist/supabase.js");
  const status = execFileSync(process.execPath, [cli, "status", "--workdir", workdir, "--output", "env"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const values = new Map<string, string>();
  for (const line of status.split(/\r?\n/)) {
    const match = line.trim().match(/^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"')) value = JSON.parse(value) as string;
    else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
    values.set(match[1], value);
  }

  const url = values.get("API_URL") ?? "";
  assertLocalE2EUrl(url);
  const publishableKey = values.get("PUBLISHABLE_KEY") ?? values.get("ANON_KEY") ?? "";
  const secretKey = values.get("SECRET_KEY") ?? values.get("SERVICE_ROLE_KEY") ?? "";
  if (
    !publishableKey ||
    !secretKey
  ) {
    throw new Error(`Authenticated E2E requires the isolated loopback Supabase API on port ${port}.`);
  }

  return {
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
    NEXT_PUBLIC_APP_URL: appUrl,
    CONSTRULINK_E2E_SUPABASE_URL: url,
    CONSTRULINK_E2E_PUBLISHABLE_KEY: publishableKey,
    CONSTRULINK_E2E_SECRET_KEY: secretKey,
    CONSTRULINK_E2E_MAIL_URL: `http://127.0.0.1:${mailPort}`,
    OPENAI_API_KEY: "",
    CONSTRULINK_AI_MODEL: "",
    CONSTRULINK_AI_MAX_OUTPUT_TOKENS: "",
  };
}

const authenticatedEnvironment = validConfiguration
  ? localSupabaseEnvironment()
  : {
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
      NEXT_PUBLIC_APP_URL: "",
      CONSTRULINK_E2E_SUPABASE_URL: "",
      CONSTRULINK_E2E_PUBLISHABLE_KEY: "",
      CONSTRULINK_E2E_SECRET_KEY: "",
      CONSTRULINK_E2E_MAIL_URL: "",
      OPENAI_API_KEY: "",
      CONSTRULINK_AI_MODEL: "",
      CONSTRULINK_AI_MAX_OUTPUT_TOKENS: "",
    };

Object.assign(process.env, authenticatedEnvironment);

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  // next dev compila cada rota na primeira visita; 5 s (padrão) estoura em página pesada.
  expect: { timeout: 15_000 },
  use: {
    baseURL: appUrl,
    ...devices["Desktop Chrome"],
  },
  projects: [
    { name: "desktop" },
    // the phone is the main device on site: the core flows also run with touch and a mobile viewport
    {
      name: "mobile",
      use: { ...devices["Pixel 7"] },
      testMatch: /(expenses|expense-regressions|work-lifecycle|conta|receipt-scanner|pagamento-parcial|mobile-regressions)\.spec\.ts/,
    },
  ],
  webServer: {
    command: `npm run dev -- --hostname 127.0.0.1 --port ${e2ePort}`,
    url: appUrl,
    env: authenticatedEnvironment,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
