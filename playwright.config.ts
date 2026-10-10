import { defineConfig, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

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
  const navigationIsolated = process.env.CONSTRULINK_E2E_NAVIGATION_ISOLATED === "1";
  const workdir = navigationIsolated
    ? resolve(root, ".superpowers/navigation-gate")
    : root;
  const projectId = navigationIsolated ? "construlink-navigation-gate" : "construlink-local-20260928-a83d";
  const port = navigationIsolated ? "57421" : "56321";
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
  const parsed = new URL(url);
  const publishableKey = values.get("PUBLISHABLE_KEY") ?? values.get("ANON_KEY") ?? "";
  const secretKey = values.get("SECRET_KEY") ?? values.get("SERVICE_ROLE_KEY") ?? "";
  if (
    parsed.protocol !== "http:" ||
    parsed.hostname !== "127.0.0.1" ||
    parsed.port !== port ||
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
    CONSTRULINK_E2E_MAIL_URL: navigationIsolated ? "http://127.0.0.1:57424" : "http://127.0.0.1:56324",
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
      testMatch: /(expenses|expense-regressions|work-lifecycle|conta|receipt-scanner)\.spec\.ts/,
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
