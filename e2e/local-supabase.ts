import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function getCredentials() {
  const url = process.env.CONSTRULINK_E2E_SUPABASE_URL;
  const publishableKey = process.env.CONSTRULINK_E2E_PUBLISHABLE_KEY;
  const secretKey = process.env.CONSTRULINK_E2E_SECRET_KEY;
  if (!url || !publishableKey || !secretKey) {
    throw new Error("Run authenticated E2E with CONSTRULINK_E2E_CONFIG=valid against local Supabase.");
  }

  const parsed = new URL(url);
  const port = process.env.CONSTRULINK_E2E_NAVIGATION_ISOLATED === "1" ? "57421" : "56321";
  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.port !== port) {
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
      // cascade em auth.users apaga obras, despesas e comprovantes
      const deleted = await admin.auth.admin.deleteUser(created.data.user.id);
      if (deleted.error) throw new Error("Could not remove local E2E Auth user.");
    },
  };
}
