import { assertLocalE2EUrl } from "./local-target";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function getCredentials() {
  const url = process.env.CONSTRULINK_E2E_SUPABASE_URL;
  const publishableKey = process.env.CONSTRULINK_E2E_PUBLISHABLE_KEY;
  const secretKey = process.env.CONSTRULINK_E2E_SECRET_KEY;
  if (!url || !publishableKey || !secretKey) {
    throw new Error("Run authenticated E2E with CONSTRULINK_E2E_CONFIG=valid against local Supabase.");
  }

  assertLocalE2EUrl(url);
  return { url, publishableKey, secretKey };
}

async function retryAuth<T>(fn: () => Promise<T>, attempts = 3, delayMs = 1000): Promise<T> {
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

export interface LocalE2EUser {
  id: string;
  email: string;
  password: string;
  client: SupabaseClient;
  dispose(): Promise<void>;
}

export async function createLocalE2EUser(): Promise<LocalE2EUser> {
  const { url, publishableKey, secretKey } = getCredentials();
  const admin = createClient(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const email = `e2e-${randomUUID()}@example.test`;
  const password = `${randomBytes(24).toString("base64url")}aA1!`;
  const created = await retryAuth(async () => {
    const res = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (res.error) throw res.error;
    return res;
  });

  const client = createClient(url, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  await retryAuth(async () => {
    const res = await client.auth.signInWithPassword({ email, password });
    if (res.error) throw res.error;
    return res;
  }).catch(async (err) => {
    await admin.auth.admin.deleteUser(created.data.user.id).catch(() => {});
    throw err;
  });

  return {
    id: created.data.user.id,
    email,
    password,
    client,
    async dispose() {
      await client.auth.signOut().catch(() => {});
      // cascade em auth.users apaga obras, despesas e comprovantes
      await retryAuth(async () => {
        const deleted = await admin.auth.admin.deleteUser(created.data.user.id);
        if (deleted.error) throw new Error("Could not remove local E2E Auth user.");
      }).catch(() => {});
    },
  };
}
