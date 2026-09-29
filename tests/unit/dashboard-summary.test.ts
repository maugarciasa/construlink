import { describe, expect, it } from "vitest";
import { financialSummarySchema } from "../../src/modules/dashboard/summary";

const id = "45000000-0000-4000-8000-000000000001";

const validSummary = {
  asOf: "2026-09-28",
  budgetInitial: null,
  budgetCurrent: null,
  recognized: { construction: "0", land: "0", documentation: "0", financing: "0", other: "0", total: "0" },
  commitmentOpen: { construction: "0", land: "0", documentation: "0", financing: "0", other: "0", total: "0" },
  paidCents: "9223372036854775807",
  payableCents: "0",
  creditedCents: "0",
  cashBalanceCents: "0",
  loanPrincipalOutstandingCents: "0",
  availableSupplierCreditCents: "0",
  budgetVarianceConstructionCents: null,
  estimatedFinalConstructionCents: null,
  estimatedFinalVarianceConstructionCents: null,
  forecastStatus: "partial",
  forecastAsOf: null,
  monthly: [{ month: "2026-09", recognizedCents: "0", paidCents: "0" }],
  categories: [],
  upcoming: [],
  recent: [],
  alerts: {
    overdueInstallments: 0,
    overdueCents: "0",
    next30DaysCents: "0",
    cashShortfallNext30DaysCents: "0",
    constructionOverBudget: false,
  },
};

describe("financial summary contract", () => {
  it("preserves cent totals above JavaScript's safe integer range as strings", () => {
    expect(financialSummarySchema.parse(validSummary).paidCents).toBe("9223372036854775807");
    expect(financialSummarySchema.safeParse({ ...validSummary, paidCents: 9223372036854776000 }).success).toBe(false);
  });

  it("rejects numeric money, malformed dates, unknown fields and invalid domain totals", () => {
    expect(financialSummarySchema.safeParse({ ...validSummary, paidCents: 12 }).success).toBe(false);
    expect(financialSummarySchema.safeParse({ ...validSummary, asOf: "2026-02-30" }).success).toBe(false);
    expect(financialSummarySchema.safeParse({ ...validSummary, unexpected: true }).success).toBe(false);
    expect(financialSummarySchema.safeParse({
      ...validSummary,
      recognized: { ...validSummary.recognized, construction: "01" },
    }).success).toBe(false);
  });

  it("limits and validates dashboard detail collections", () => {
    expect(financialSummarySchema.safeParse({
      ...validSummary,
      categories: [{ id, name: "Materiais", recognizedCents: "12345" }],
    }).success).toBe(true);
    expect(financialSummarySchema.safeParse({
      ...validSummary,
      categories: Array.from({ length: 11 }, (_, index) => ({ id: `45000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, name: "Categoria", recognizedCents: "1" })),
    }).success).toBe(false);
  });
});
