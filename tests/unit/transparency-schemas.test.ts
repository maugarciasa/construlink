import { describe, expect, it } from "vitest";
import { parsePublicSummary, percentSpent } from "@/modules/transparency/summary";
import { publicLinkInputSchema } from "@/modules/transparency/schemas";

const id = "00000000-0000-4000-8000-000000000001";
const flags = { showTotals: false, showCategories: false, showBudget: false, showProgress: false };

describe("public link input", () => {
  it("requires at least one visible section", () => {
    expect(publicLinkInputSchema.safeParse({ workId: id, title: "", ...flags, expiresInDays: 0 }).success).toBe(false);
    expect(publicLinkInputSchema.safeParse({ workId: id, title: "", ...flags, showTotals: true, expiresInDays: 30 }).success).toBe(true);
  });
  it("only accepts the offered expiry choices and nulls an empty title", () => {
    expect(publicLinkInputSchema.safeParse({ workId: id, title: "", ...flags, showTotals: true, expiresInDays: 15 }).success).toBe(false);
    expect(publicLinkInputSchema.parse({ workId: id, title: "  ", ...flags, showTotals: true, expiresInDays: 7 }).title).toBeNull();
  });
});

describe("public summary", () => {
  const valid = { title: null, workName: "Casa", status: "active", expectedEndOn: null };
  it("parses a minimal payload and rejects malformed ones", () => {
    expect(parsePublicSummary(valid)?.workName).toBe("Casa");
    expect(parsePublicSummary({ ...valid, status: "deleted" })).toBeNull();
    expect(parsePublicSummary({ ...valid, totals: { spentCents: -1, paidCents: 0, pendingCents: 0 } })).toBeNull();
    expect(parsePublicSummary(null)).toBeNull();
  });
  it("computes the spent percentage only with a plan", () => {
    expect(percentSpent(50, 200)).toBe(25);
    expect(percentSpent(50, 0)).toBeNull();
  });
});
