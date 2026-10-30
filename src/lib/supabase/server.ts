import "server-only";

import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { readPublicEnvironment } from "@/lib/environment";
import { getSupabaseCookieOptions } from "@/lib/supabase/cookie-options";
import { logActionError } from "@/lib/log";

/**
 * Logs every failed PostgREST call in one place; services turn the error into a generic message for the user.
 * 401 is skipped: it is the expected answer for a signed-out visitor (RLS/grants deny `anon`), not a failure.
 */
export const loggingFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if (!response.ok && response.status !== 401) {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
    if (path.startsWith("/rest/v1/")) {
      const body: { code?: string; message?: string } = await response.clone().json().catch(() => ({}));
      logActionError(`db ${init?.method ?? "GET"} ${path}`, {
        code: body.code ?? String(response.status),
        message: body.message ?? response.statusText,
      });
    }
  }
  return response;
};

export const createSupabaseServerClient = cache(async () => {
  const environment = readPublicEnvironment({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  const cookieStore = await cookies();

  return createServerClient(
    environment.NEXT_PUBLIC_SUPABASE_URL,
    environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookieOptions: getSupabaseCookieOptions(),
      global: { fetch: loggingFetch },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Server Components cannot write cookies. Proxy refreshes sessions before rendering.
          }
        },
      },
    },
  );
});

/** Server Action entry: the request's client and the signed-in user id, or undefined without a valid session. */
export async function getSession() {
  const db = await createSupabaseServerClient();
  const { data } = await db.auth.getUser();
  return data.user ? { db, userId: data.user.id } : undefined;
}

/** Memoized per-request authentication check to avoid redundant roundtrips across layouts and pages. */
export const getAuthUser = cache(async () => {
  const db = await createSupabaseServerClient();
  return db.auth.getUser();
});

/** Memoized per-request token claims to avoid redundant roundtrips across layouts and queries. */
export const getAuthClaims = cache(async () => {
  const db = await createSupabaseServerClient();
  return db.auth.getClaims();
});
