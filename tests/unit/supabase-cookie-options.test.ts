import { describe, expect, it } from "vitest";
import { getSupabaseCookieOptions } from "@/lib/supabase/cookie-options";

describe("getSupabaseCookieOptions", () => {
  it("enables secure cookies in production", () => {
    expect(getSupabaseCookieOptions("production")).toEqual({ secure: true, sameSite: "lax" });
  });

  it("does not enable secure cookies outside production", () => {
    expect(getSupabaseCookieOptions("development")).toBeUndefined();
    expect(getSupabaseCookieOptions("test")).toBeUndefined();
    expect(getSupabaseCookieOptions(undefined)).toBeUndefined();
  });
});
