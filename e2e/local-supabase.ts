import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { deleteLocalWorkFixtures } from "../tests/helpers/local-cleanup";

function getCredentials() {
  const url = process.env.CONSTRULINK_E2E_SUPABASE_URL;
  const publishableKey = process.env.CONSTRULINK_E2E_PUBLISHABLE_KEY;
  const secretKey = process.env.CONSTRULINK_E2E_SECRET_KEY;
  if (!url || !publishableKey || !secretKey) {
    throw new Error("Run authenticated E2E with CONSTRULINK_E2E_CONFIG=valid against local Supabase.");
  }

  const parsed = new URL(url);
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.port !== "56321") {
    throw new Error("Refusing an E2E Auth target outside the isolated local Supabase API.");
  }
  return { url, publishableKey, secretKey };
}

export interface LocalE2EUser {
  id: string;
  email: string;
  password: string;
  client: SupabaseClient;
  dispose(): Promise<void>;
}

export async function getWorkToday(client: SupabaseClient, workId: string): Promise<string> {
  const { data, error } = await client.from("works").select("timezone").eq("id", workId).single();
  if (error || !data) throw error ?? new Error("Could not read work timezone for E2E date assertion.");
  return new Intl.DateTimeFormat("sv-SE", { timeZone: data.timezone }).format(new Date());
}

export async function createLocalE2EUser(): Promise<LocalE2EUser> {
  const { url, publishableKey, secretKey } = getCredentials();
  const admin = createClient(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const email = `e2e-${randomUUID()}@example.test`;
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

  return {
    id: created.data.user.id,
    email,
    password,
    client,
    async dispose() {
      await client.auth.signOut();
      const { data: works } = await admin.from("works").select("id").eq("owner_id", created.data.user.id);
      const workIds = works?.map(({ id }) => id) ?? [];
      if (workIds.length) {
        for (const workId of workIds) {
          const prefix = `${created.data.user.id}/${workId}`;
          const { data: objects, error: listError } = await admin.storage
            .from("cost-reference-files")
            .list(prefix, { limit: 1000 });
          if (listError) throw new Error("Could not list local reference fixture files.");
          const paths = (objects ?? []).map(({ name }) => `${prefix}/${name}`);
          if (paths.length) {
            const { error: removeError } = await admin.storage.from("cost-reference-files").remove(paths);
            if (removeError) throw new Error("Could not remove local reference fixture files.");
          }
        }
        deleteLocalWorkFixtures(workIds);
      }
      const deleted = await admin.auth.admin.deleteUser(created.data.user.id);
      if (deleted.error) throw new Error("Could not remove local E2E Auth user.");
    },
  };
}
