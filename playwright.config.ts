import { defineConfig, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const validConfiguration = process.env.MINHA_OBRA_E2E_CONFIG === "valid";
const appUrl = "http://localhost:3000";

function localSupabaseEnvironment(): Record<string, string> {
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes('project_id = "minha-obra-local-20260928-a83d"')) {
    throw new Error("Authenticated E2E requires the isolated Minha Obra local Supabase project.");
  }

  const cli = resolve(root, "node_modules/supabase/dist/supabase.js");
  const status = execFileSync(process.execPath, [cli, "status", "--workdir", root, "--output", "env"], {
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
    parsed.port !== "56321" ||
    !publishableKey ||
    !secretKey
  ) {
    throw new Error("Authenticated E2E requires the isolated loopback Supabase API on port 56321.");
  }

  return {
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
    NEXT_PUBLIC_APP_URL: appUrl,
    MINHA_OBRA_E2E_SUPABASE_URL: url,
    MINHA_OBRA_E2E_PUBLISHABLE_KEY: publishableKey,
    MINHA_OBRA_E2E_SECRET_KEY: secretKey,
    MINHA_OBRA_E2E_MAIL_URL: "http://127.0.0.1:56324",
  };
}

const authenticatedEnvironment = validConfiguration
  ? localSupabaseEnvironment()
  : {
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
      NEXT_PUBLIC_APP_URL: "",
      MINHA_OBRA_E2E_SUPABASE_URL: "",
      MINHA_OBRA_E2E_PUBLISHABLE_KEY: "",
      MINHA_OBRA_E2E_SECRET_KEY: "",
      MINHA_OBRA_E2E_MAIL_URL: "",
    };

Object.assign(process.env, authenticatedEnvironment);

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  use: {
    baseURL: appUrl,
    ...devices["Desktop Chrome"],
  },
  webServer: {
    command: "npm run dev -- --hostname 127.0.0.1",
    url: appUrl,
    env: authenticatedEnvironment,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
