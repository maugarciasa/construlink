import { defineConfig, devices } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";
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
  loadEnvConfig(root);
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes('project_id = "construlink-local-20260928-a83d"')) {
    throw new Error("Authenticated E2E requires the isolated Construlink local Supabase project.");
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

  const configuredDocumentVerifier = process.env.CONSTRULINK_DOCUMENT_VERIFIER_SECRET;
  if (configuredDocumentVerifier && !/^[0-9a-f]{64}$/i.test(configuredDocumentVerifier)) {
    throw new Error("The local document verifier secret must contain 64 hexadecimal characters.");
  }
  const documentVerifierSecret = configuredDocumentVerifier ?? randomBytes(32).toString("hex");
  const documentVerifierHash = createHash("sha256").update(documentVerifierSecret, "utf8").digest("hex");
  try {
    execFileSync(
      process.execPath,
      [
        cli,
        "db",
        "query",
        "--local",
        "--workdir",
        root,
        "--output-format",
        "json",
        `do $e2e$ begin insert into app_private.document_verifier_config (singleton, secret_hash) values (true, decode('${documentVerifierHash}', 'hex')) on conflict (singleton) do update set secret_hash = excluded.secret_hash where app_private.document_verifier_config.secret_hash = excluded.secret_hash or not exists (select 1 from public.documents); if not exists (select 1 from app_private.document_verifier_config where singleton and secret_hash = decode('${documentVerifierHash}', 'hex')) then raise exception 'E2E document verifier does not match the configured local secret'; end if; end $e2e$;`,
      ],
      { cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "ignore", "pipe"] },
    );
  } catch {
    throw new Error("E2E document verifier was not changed because existing documents use another secret. Configure the matching server secret locally.");
  }

  return {
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
    NEXT_PUBLIC_APP_URL: appUrl,
    CONSTRULINK_E2E_SUPABASE_URL: url,
    CONSTRULINK_E2E_PUBLISHABLE_KEY: publishableKey,
    CONSTRULINK_E2E_SECRET_KEY: secretKey,
    CONSTRULINK_E2E_MAIL_URL: "http://127.0.0.1:56324",
    CONSTRULINK_DOCUMENT_VERIFIER_SECRET: documentVerifierSecret,
    SUPABASE_SECRET_KEY: "",
    OPENAI_API_KEY: "",
    CONSTRULINK_AI_MODEL: "",
    CONSTRULINK_AI_MONTHLY_BUDGET_USD: "",
    CONSTRULINK_AI_INPUT_USD_PER_MILLION_TOKENS: "",
    CONSTRULINK_AI_OUTPUT_USD_PER_MILLION_TOKENS: "",
    CONSTRULINK_AI_MAX_INPUT_TOKENS: "",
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
      CONSTRULINK_DOCUMENT_VERIFIER_SECRET: "",
      SUPABASE_SECRET_KEY: "",
      OPENAI_API_KEY: "",
      CONSTRULINK_AI_MODEL: "",
      CONSTRULINK_AI_MONTHLY_BUDGET_USD: "",
      CONSTRULINK_AI_INPUT_USD_PER_MILLION_TOKENS: "",
      CONSTRULINK_AI_OUTPUT_USD_PER_MILLION_TOKENS: "",
      CONSTRULINK_AI_MAX_INPUT_TOKENS: "",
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
  webServer: {
    command: `npm run dev -- --hostname 127.0.0.1 --port ${e2ePort}`,
    url: appUrl,
    env: authenticatedEnvironment,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
