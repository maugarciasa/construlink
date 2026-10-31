import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/types/database.generated";

// The merge gate runs these tests against its own throwaway stack, like the E2E (playwright.config.ts).
const NAVIGATION_ISOLATED = process.env.CONSTRULINK_E2E_NAVIGATION_ISOLATED === "1";
const PROJECT_ID = NAVIGATION_ISOLATED ? "construlink-navigation-gate" : "construlink-local-20260928-a83d";
const API_PORT = NAVIGATION_ISOLATED ? "57421" : "56321";
let cachedLocalCredentials: LocalCredentials | undefined;

interface LocalCredentials {
  url: string;
  publishableKey: string;
  secretKey: string;
}

interface TestUser {
  id: string;
  client: SupabaseClient<Database>;
}

function parseStatusEnvironment(output: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const line of output.split(/\r?\n/)) {
    const match = line.trim().match(/^(?:export\s+)?([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!match) continue;

    let value = match[2].trim();
    if (value.startsWith("\"") && value.endsWith("\"")) value = JSON.parse(value) as string;
    else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
    values.set(match[1], value);
  }
  return values;
}

export function getLocalCredentials(): LocalCredentials {
  const projectRoot = process.cwd();
  const workdir = NAVIGATION_ISOLATED ? resolve(projectRoot, ".superpowers/navigation-gate") : projectRoot;
  const config = readFileSync(resolve(workdir, "supabase/config.toml"), "utf8");
  const projectId = config.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1];
  if (projectId !== PROJECT_ID) {
    throw new Error(`Integration tests require ephemeral project ${PROJECT_ID}; got ${projectId ?? "no project_id"}`);
  }
  if (cachedLocalCredentials) return cachedLocalCredentials;

  const cli = resolve(projectRoot, "node_modules/supabase/dist/supabase.js");
  let output: string;
  try {
    output = execFileSync(process.execPath, [cli, "status", "--workdir", workdir, "-o", "env"], {
      cwd: projectRoot,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (cause) {
    throw new Error(
      "O Supabase local não está rodando ou não respondeu ao status. Inicie o stack com 'npx supabase start' ou utilize 'npm run test:navigation' para rodar no stack efêmero isolado.",
      { cause },
    );
  }
  const environment = parseStatusEnvironment(output);
  const url = environment.get("API_URL") ?? "";
  const parsedUrl = new URL(url);
  if (
    parsedUrl.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(parsedUrl.hostname) ||
    parsedUrl.port !== API_PORT ||
    parsedUrl.pathname !== "/"
  ) {
    throw new Error(`Refusing integration target outside the isolated loopback API: ${url || "missing API_URL"}`);
  }

  const publishableKey = environment.get("PUBLISHABLE_KEY") ?? environment.get("ANON_KEY") ?? "";
  const secretKey = environment.get("SECRET_KEY") ?? environment.get("SERVICE_ROLE_KEY") ?? "";
  if (!publishableKey || !secretKey) {
    throw new Error("Local Supabase status did not provide publishable and local secret keys");
  }

  cachedLocalCredentials = { url, publishableKey, secretKey };
  return cachedLocalCredentials;
}

/** SQL direto no Postgres do stack efêmero do gate (app_private não é exposto pela API). */
function runSql(statement: string) {
  if (!NAVIGATION_ISOLATED) throw new Error("sql() só roda no stack efêmero (CONSTRULINK_E2E_NAVIGATION_ISOLATED=1)");
  getLocalCredentials();
  execFileSync(
    "docker",
    ["exec", `supabase_db_${PROJECT_ID}`, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", statement],
    { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
}

async function retryAuth<T>(fn: () => Promise<T>, attempts = 3, delayMs = 500): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastError;
}

async function createAuthenticatedUser(
  admin: SupabaseClient<Database>,
  url: string,
  publishableKey: string,
): Promise<TestUser> {
  const email = `test-${randomUUID()}@example.test`;
  const password = `${randomBytes(24).toString("base64url")}aA1!`;
  const created = await retryAuth(async () => {
    const res = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (res.error) throw res.error;
    return res;
  });

  const client = createClient<Database>(url, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  await retryAuth(async () => {
    const res = await client.auth.signInWithPassword({ email, password });
    if (res.error) throw res.error;
    return res;
  }).catch(async (err) => {
    await admin.auth.admin.deleteUser(created.data.user.id);
    throw err;
  });
  return { id: created.data.user.id, client };
}

export interface Scenario {
  userA: TestUser;
  userB: TestUser;
  workA: string;
  workB: string;
  categoryA: string;
  categoryB: string;
  /** Executa SQL como superusuário no stack efêmero. */
  sql: (statement: string) => void;
  /** Usuário extra, apagado no cleanup. */
  addUser: () => Promise<TestUser>;
  cleanup: () => Promise<void>;
}

export async function createScenario(): Promise<Scenario> {
  const credentials = getLocalCredentials();
  const admin = createClient<Database>(credentials.url, credentials.secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const userIds: string[] = [];

  async function seed(user: TestUser, label: string) {
    const work = await user.client
      .from("works")
      .insert({ owner_id: user.id, name: `Obra ${label} ${randomUUID()}` })
      .select("id")
      .single();
    if (work.error) throw work.error;
    const category = await user.client
      .from("categories")
      .insert({ owner_id: user.id, work_id: work.data.id, name: "Materiais", kind: "material", position: 0 })
      .select("id")
      .single();
    if (category.error) throw category.error;
    return { workId: work.data.id, categoryId: category.data.id };
  }

  try {
    const userA = await createAuthenticatedUser(admin, credentials.url, credentials.publishableKey);
    userIds.push(userA.id);
    const userB = await createAuthenticatedUser(admin, credentials.url, credentials.publishableKey);
    userIds.push(userB.id);
    const a = await seed(userA, "A");
    const b = await seed(userB, "B");
    return {
      userA,
      userB,
      workA: a.workId,
      workB: b.workId,
      categoryA: a.categoryId,
      categoryB: b.categoryId,
      sql: runSql,
      addUser: async () => {
        const user = await createAuthenticatedUser(admin, credentials.url, credentials.publishableKey);
        userIds.push(user.id);
        return user;
      },
      // cascade em auth.users apaga obras e filhos
      cleanup: async () => {
        for (const id of userIds) await admin.auth.admin.deleteUser(id).catch(() => {});
      },
    };
  } catch (error) {
    for (const id of userIds) await admin.auth.admin.deleteUser(id).catch(() => {});
    throw error;
  }
}
