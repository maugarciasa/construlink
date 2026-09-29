import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const PROJECT_ID = "construlink-local-20260928-a83d";
const API_PORT = "56321";
let cachedLocalCredentials: LocalCredentials | undefined;

interface LocalCredentials {
  url: string;
  publishableKey: string;
  secretKey: string;
}

interface TestUser {
  id: string;
  client: SupabaseClient;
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

function getLocalCredentials(): LocalCredentials {
  const projectRoot = process.cwd();
  const config = readFileSync(resolve(projectRoot, "supabase/config.toml"), "utf8");
  const projectId = config.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1];
  if (projectId !== PROJECT_ID) {
    throw new Error(`Integration tests require ephemeral project ${PROJECT_ID}; got ${projectId ?? "no project_id"}`);
  }
  if (cachedLocalCredentials) return cachedLocalCredentials;

  const cli = resolve(projectRoot, "node_modules/supabase/dist/supabase.js");
  const output = execFileSync(process.execPath, [cli, "status", "--workdir", projectRoot, "-o", "env"], {
    cwd: projectRoot,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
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

function deleteLocalDocumentMetadata(documentIds: string[]) {
  if (documentIds.length === 0) return;
  if (documentIds.some((id) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))) {
    throw new Error("Refusing local document cleanup for an invalid document fixture ID.");
  }
  const root = process.cwd();
  const config = readFileSync(resolve(root, "supabase/config.toml"), "utf8");
  if (!config.includes(`project_id = "${PROJECT_ID}"`)) {
    throw new Error("Refusing document cleanup outside the isolated local Construlink project.");
  }
  const ids = documentIds.map((id) => `'${id}'::uuid`).join(", ");
  const cleanup = `do $document_cleanup$
declare v_library_item_ids uuid[];
begin
  select coalesce(array_agg(distinct library_item_id), array[]::uuid[]) into v_library_item_ids
  from public.document_library_versions where document_id in (${ids});
  delete from public.document_links where document_id in (${ids});
  delete from public.document_library_versions where document_id in (${ids});
  delete from public.document_library_items where id = any(v_library_item_ids);
  delete from app_private.document_upload_claims where document_id in (${ids});
end;
$document_cleanup$;`;
  try {
    execFileSync(process.execPath, [resolve(root, "node_modules/supabase/dist/supabase.js"), "db", "query", cleanup,
      "--local", "--workdir", root, "--output-format", "json"], {
      cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error("Could not clean document fixtures from the isolated local database.");
  }
}

async function createAuthenticatedUser(
  admin: SupabaseClient,
  url: string,
  publishableKey: string,
): Promise<TestUser> {
  const email = `test-${randomUUID()}@example.test`;
  const password = `${randomBytes(24).toString("base64url")}aA1!`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;

  const client = createClient(url, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) {
    await admin.auth.admin.deleteUser(created.data.user.id);
    throw signedIn.error;
  }
  return { id: created.data.user.id, client };
}

export interface Scenario {
  userA: TestUser;
  userB: TestUser;
  publicClient: SupabaseClient;
  workA: string;
  workB: string;
  registerDocument: (documentId: string) => void;
  registerStorageObject: (objectPath: string) => void;
  confirmDocumentFixture: (documentId: string, sha256Hex: string) => Promise<void>;
  cleanup: () => Promise<void>;
}

export async function createScenario(): Promise<Scenario> {
  const credentials = getLocalCredentials();
  const admin = createClient(credentials.url, credentials.secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const users: TestUser[] = [];
  const workIds: string[] = [];
  const documentIds: string[] = [];
  const objectPaths: string[] = [];

  try {
    users.push(await createAuthenticatedUser(admin, credentials.url, credentials.publishableKey));
    users.push(await createAuthenticatedUser(admin, credentials.url, credentials.publishableKey));

    const workAResult = await users[0].client
      .from("works")
      .insert({ owner_id: users[0].id, name: `Obra A ${randomUUID()}`, timezone: "America/Sao_Paulo" })
      .select("id")
      .single();
    if (workAResult.error) throw workAResult.error;
    workIds.push(workAResult.data.id);

    const workBResult = await users[1].client
      .from("works")
      .insert({ owner_id: users[1].id, name: `Obra B ${randomUUID()}`, timezone: "America/Sao_Paulo" })
      .select("id")
      .single();
    if (workBResult.error) throw workBResult.error;
    workIds.push(workBResult.data.id);

    return {
      userA: users[0],
      userB: users[1],
      publicClient: createClient(credentials.url, credentials.publishableKey, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      }),
      workA: workIds[0],
      workB: workIds[1],
      registerDocument: (documentId) => documentIds.push(documentId),
      registerStorageObject: (objectPath) => objectPaths.push(objectPath),
      confirmDocumentFixture: async (documentId, sha256Hex) => {
        if (!/^[0-9a-f]{64}$/i.test(sha256Hex)) throw new Error("Storage fixture hash must be SHA-256 hex");
        const confirmed = await admin
          .from("documents")
          .update({ status: "ready", sha256: `\\x${sha256Hex}` })
          .eq("id", documentId)
          .select("id")
          .single();
        if (confirmed.error) throw confirmed.error;
      },
      cleanup: async () => {
        if (objectPaths.length > 0) {
          const removedObjects = await admin.storage.from("work-documents").remove(objectPaths);
          if (removedObjects.error) throw removedObjects.error;
        }
        if (documentIds.length > 0) {
          deleteLocalDocumentMetadata(documentIds);
          const deletedDocuments = await admin.from("documents").delete().in("id", documentIds);
          if (deletedDocuments.error) throw deletedDocuments.error;
        }
        const deletedWorks = await admin.from("works").delete().in("id", workIds);
        if (deletedWorks.error) throw deletedWorks.error;
        for (const user of users) {
          const deletedUser = await admin.auth.admin.deleteUser(user.id);
          if (deletedUser.error) throw deletedUser.error;
        }
      },
    };
  } catch (error) {
    if (workIds.length > 0) await admin.from("works").delete().in("id", workIds);
    for (const user of users) await admin.auth.admin.deleteUser(user.id);
    throw error;
  }
}
