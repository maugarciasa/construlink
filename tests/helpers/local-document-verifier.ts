import { randomBytes, createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { closeSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
const LOCAL_PROJECT_ID = "construlink-local-20260928-a83d";
const LOCAL_API_PORT = "56321";

type LocalCredentials = { url: string; publishableKey: string; secretKey: string };
export type LocalDocumentVerifier = { secret: string; admin: SupabaseClient };

let localVerifier: Promise<LocalDocumentVerifier> | undefined;

function parseEnvironment(output: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const line of output.split(/\r?\n/)) {
    const match = line.trim().match(/^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"')) value = JSON.parse(value) as string;
    else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
    result.set(match[1], value);
  }
  return result;
}

function localCredentials(): LocalCredentials {
  const projectRoot = process.cwd();
  const config = readFileSync(resolve(projectRoot, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${LOCAL_PROJECT_ID}"`)) {
    throw new Error("Reference integration tests require the isolated local Supabase project.");
  }

  const cli = resolve(projectRoot, "node_modules/supabase/dist/supabase.js");
  let output = "";
  try {
    output = execFileSync(process.execPath, [cli, "status", "--workdir", projectRoot, "-o", "env"], {
      cwd: projectRoot,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error("Could not verify the isolated local Supabase endpoint.");
  }
  const environment = parseEnvironment(output);
  const url = environment.get("API_URL") ?? "";
  let endpoint: URL;
  try {
    endpoint = new URL(url);
  } catch {
    throw new Error("The local Supabase endpoint is missing or invalid.");
  }
  if (endpoint.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname)
    || endpoint.port !== LOCAL_API_PORT || endpoint.pathname !== "/") {
    throw new Error("Refusing reference integration setup outside the expected loopback API.");
  }

  const publishableKey = environment.get("PUBLISHABLE_KEY") ?? environment.get("ANON_KEY") ?? "";
  const secretKey = environment.get("SECRET_KEY") ?? environment.get("SERVICE_ROLE_KEY") ?? "";
  if (!publishableKey || !secretKey) throw new Error("Local Supabase credentials are unavailable.");
  return { url, publishableKey, secretKey };
}

function provisionVerifierHash(projectRoot: string, verifierHash: string) {
  const sql = `do $local_verifier$
declare v_hash bytea := decode('${verifierHash}', 'hex');
begin
  if exists (select 1 from public.documents)
     and not exists (select 1 from app_private.document_verifier_config where singleton and secret_hash = v_hash) then
    raise exception 'refusing to replace document verifier while document records exist';
  end if;
  insert into app_private.document_verifier_config(singleton, secret_hash) values (true, v_hash)
  on conflict (singleton) do update set secret_hash = excluded.secret_hash
    where not exists (select 1 from public.documents)
       or app_private.document_verifier_config.secret_hash = excluded.secret_hash;
  if not exists (select 1 from app_private.document_verifier_config where singleton and secret_hash = v_hash) then
    raise exception 'document verifier hash was not provisioned';
  end if;
end
$local_verifier$;`;
  try {
    execFileSync(process.execPath, [
      resolve(projectRoot, "node_modules/supabase/dist/supabase.js"),
      "db", "query", sql, "--local", "--workdir", projectRoot, "--output-format", "json",
    ], { cwd: projectRoot, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const err = error as { stdout?: string | Buffer; stderr?: string | Buffer; message?: string };
    const stdout = err.stdout ? String(err.stdout) : "";
    const stderr = err.stderr ? String(err.stderr) : "";
    const combined = `${stderr}\n${stdout}`.trim();
    if (combined.includes("refusing to replace document verifier while document records exist")) {
      throw new Error("Local document verifier hash does not match existing document records in the database. Configure the matching CONSTRULINK_DOCUMENT_VERIFIER_SECRET in .env.local or run 'npm run db:reset:local'.");
    }
    throw new Error(`Could not safely provision the local document-verifier hash:\nSTDERR: ${stderr}\nSTDOUT: ${stdout}`);
  }
}

function sharedLocalTestSecret(): string {
  const secretPath = join(tmpdir(), `${LOCAL_PROJECT_ID}-document-verifier.secret`);
  try {
    const stored = readFileSync(secretPath, "utf8").trim();
    if (/^[0-9a-f]{64}$/i.test(stored)) return stored;
    throw new Error("Stored local test verifier has invalid format.");
  } catch (error) {
    if (error instanceof Error && error.message === "Stored local test verifier has invalid format.") throw error;
    const secret = randomBytes(32).toString("hex");
    let descriptor: number;
    try {
      descriptor = openSync(secretPath, "wx", 0o600);
    } catch (createError) {
      if (createError && typeof createError === "object" && (createError as NodeJS.ErrnoException).code === "EEXIST") {
        const stored = readFileSync(secretPath, "utf8").trim();
        if (/^[0-9a-f]{64}$/i.test(stored)) return stored;
      }
      throw new Error("Could not create the shared local test verifier.");
    }
    try {
      writeFileSync(descriptor, secret, "utf8");
    } finally {
      closeSync(descriptor);
    }
    return secret;
  }
}

function loadLocalEnvFile(projectRoot: string) {
  try {
    const content = readFileSync(resolve(projectRoot, ".env.local"), "utf8");
    const env = parseEnvironment(content);
    for (const [key, val] of env) {
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {}
}

/**
 * Use the shared document-verifier secret, or one ephemeral value for this test
 * process. Only its SHA-256 is written to the guarded local database.
 */
export function getLocalDocumentVerifier(): Promise<LocalDocumentVerifier> {
  localVerifier ??= Promise.resolve().then(() => {
    loadLocalEnvFile(process.cwd());
    const credentials = localCredentials();
    const environmentSecret = process.env.CONSTRULINK_DOCUMENT_VERIFIER_SECRET;
    if (environmentSecret && !/^[0-9a-f]{64}$/i.test(environmentSecret)) {
      throw new Error("The configured document-verifier secret must be 64 hexadecimal characters.");
    }
    if (environmentSecret) {
      try {
        writeFileSync(join(tmpdir(), `${LOCAL_PROJECT_ID}-document-verifier.secret`), environmentSecret, "utf8");
      } catch {}
    }
    const secret = environmentSecret ?? sharedLocalTestSecret();
    const hash = createHash("sha256").update(secret, "utf8").digest("hex");
    provisionVerifierHash(process.cwd(), hash);
    return {
      secret,
      admin: createClient(credentials.url, credentials.secretKey, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      }),
    };
  });
  return localVerifier;
}
