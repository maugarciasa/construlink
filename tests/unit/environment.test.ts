import { describe, expect, it } from "vitest";
import { readPublicEnvironment } from "../../src/lib/environment";

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
};

describe("readPublicEnvironment", () => {
  it("rejects an invalid Supabase URL", () => {
    expect(() =>
      readPublicEnvironment({ ...valid, NEXT_PUBLIC_SUPABASE_URL: "not-a-url" }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it("returns only the two public values even if secrets are present", () => {
    expect(
      readPublicEnvironment({
        ...valid,
        SUPABASE_SECRET_KEY: "do-not-expose",
        DATABASE_URL: "postgres://private",
      }),
    ).toEqual(valid);
  });

  it("reports missing configuration without including supplied secret values", () => {
    const read = () =>
      readPublicEnvironment({ SUPABASE_SECRET_KEY: "do-not-expose" });
    expect(read).toThrow("NEXT_PUBLIC_SUPABASE_URL");
    expect(read).not.toThrow("do-not-expose");
  });
});
