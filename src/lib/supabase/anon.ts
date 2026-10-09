import "server-only";

import { createClient } from "@supabase/supabase-js";
import { readPublicEnvironment } from "@/lib/environment";
import { loggingFetch } from "@/lib/supabase/server";
import type { Database } from "@/types/database.generated";

/** Cliente sem sessão nem cookies, para jobs que se autenticam por segredo próprio (funções SQL liberadas a `anon`). */
export function createAnonClient() {
  const environment = readPublicEnvironment({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  return createClient<Database>(
    environment.NEXT_PUBLIC_SUPABASE_URL,
    environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: loggingFetch },
    },
  );
}
