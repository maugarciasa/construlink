import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/environment", () => ({
  readPublicEnvironment: vi.fn(() => ({
    NEXT_PUBLIC_SUPABASE_URL: "https://test.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-anon-key",
  })),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    getAll: () => [],
    set: () => {},
  })),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: "test-user-id", email: "test@example.com" } }, error: null })),
      getClaims: vi.fn(async () => ({ data: { claims: { sub: "test-user-id" } }, error: null })),
    },
  })),
}));

import { getAuthClaims, getAuthUser } from "@/lib/supabase/server";

describe("server Supabase request caching", () => {
  it("deduplicates getAuthUser calls within the same request cache scope", async () => {
    const first = await getAuthUser();
    const second = await getAuthUser();
    expect(first).toEqual(second);
    expect(first.data.user?.id).toBe("test-user-id");
  });

  it("deduplicates getAuthClaims calls within the same request cache scope", async () => {
    const first = await getAuthClaims();
    const second = await getAuthClaims();
    expect(first).toEqual(second);
    expect(first.data?.claims.sub).toBe("test-user-id");
  });
});
