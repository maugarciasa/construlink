import type { CookieOptionsWithName } from "@supabase/ssr";

export function getSupabaseCookieOptions(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): CookieOptionsWithName | undefined {
  if (nodeEnv === "production") {
    return { secure: true, sameSite: "lax" };
  }
  return undefined;
}
