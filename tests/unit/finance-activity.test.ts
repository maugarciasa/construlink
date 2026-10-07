import { describe, expect, it } from "vitest";
import {
  financialActivityFiltersSchema,
  financialActivitySchema,
  financialPayablesSchema,
} from "../../src/modules/finance/activity";

describe("financial activity contracts", () => {
  it("accepts civil date and dimension filters without converting cents to numbers", () => {
    expect(financialActivityFiltersSchema.parse({
      from: "2026-09-01",
      to: "2026-09-30",
      counterpartyId: "10000000-0000-4000-8000-000000000001",
      status: "open",
      limit: "50",
      offset: "0",
    })).toMatchObject({ from: "2026-09-01", status: "open", limit: 50, offset: 0 });
  });

  it("accepts empty strings for from and to, normalizing to undefined", () => {
    const parsed = financialActivityFiltersSchema.parse({
      from: "",
      to: "",
      status: "open",
    });
    expect(parsed.from).toBeUndefined();
    expect(parsed.to).toBeUndefined();
  });

  it("rejects reversed date ranges and hostile pagination", () => {
    expect(financialActivityFiltersSchema.safeParse({ from: "2026-10-01", to: "2026-09-30" }).success).toBe(false);
    expect(financialActivityFiltersSchema.safeParse({ limit: "1000000" }).success).toBe(false);
    expect(financialActivityFiltersSchema.safeParse({ status: "all;drop table" }).success).toBe(false);
  });

  it("keeps money as canonical integer text in activity and payable results", () => {
    const cents = "9007199254740993";
    const common = {
      id: "10000000-0000-4000-8000-000000000002",
      eventId: "10000000-0000-4000-8000-000000000003",
      occurredOn: "2026-09-28",
      type: "record_expense",
      description: "Material",
      counterparty: "Fornecedor",
      commitmentCents: cents,
      recognizedCents: cents,
      paidCents: "0",
      cashCents: "0",
    };
    expect(financialActivitySchema.parse([common])[0].recognizedCents).toBe(cents);
    expect(financialPayablesSchema.parse([{
      installmentId: common.id,
      obligationId: common.eventId,
      dueOn: common.occurredOn,
      description: common.description,
      counterpartyId: common.eventId,
      counterparty: common.counterparty,
      originalCents: cents,
      adjustedCents: "0",
      settledCents: "0",
      remainingCents: cents,
      status: "open",
    }])[0].remainingCents).toBe(cents);
  });
});
