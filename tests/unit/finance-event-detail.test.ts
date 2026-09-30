import { describe, expect, it } from "vitest";
import { getCashReversalStatus, getReversibleAllocations } from "../../src/modules/finance/event-detail";

describe("financial event detail", () => {
  it("keeps reversible balances exact above JavaScript's safe integer range", () => {
    const result = getReversibleAllocations({
      eventId: "75000000-0000-4000-8000-000000000001",
      eventType: "record_expense",
      payments: [{ id: "85000000-0000-4000-8000-000000000001", sourceKind: "cash" }],
      allocations: [
        {
          paymentId: "85000000-0000-4000-8000-000000000001",
          financeEventId: "75000000-0000-4000-8000-000000000001",
          installmentId: "95000000-0000-4000-8000-000000000001",
          amountCents: "9007199254740993",
          installmentNumber: "1",
          dueOn: "2026-10-01",
        },
        {
          paymentId: "85000000-0000-4000-8000-000000000001",
          financeEventId: "75000000-0000-4000-8000-000000000002",
          installmentId: "95000000-0000-4000-8000-000000000001",
          amountCents: "-1",
          installmentNumber: "1",
          dueOn: "2026-10-01",
        },
      ],
    });

    expect(result).toEqual([{
      paymentId: "85000000-0000-4000-8000-000000000001",
      creditEffectId: null,
      installmentId: "95000000-0000-4000-8000-000000000001",
      installmentNumber: "1",
      dueOn: "2026-10-01",
      maximumCents: "9007199254740992",
    }]);
  });

  it("recognizes multiple partial and complete reversals without floating point", () => {
    const common = {
      eventId: "75000000-0000-4000-8000-000000000001",
      eventType: "record_expense",
      payments: [{ id: "85000000-0000-4000-8000-000000000001", sourceKind: "cash" as const }],
    };
    const original = {
      paymentId: "85000000-0000-4000-8000-000000000001",
      financeEventId: common.eventId,
      installmentId: "95000000-0000-4000-8000-000000000001",
      amountCents: "5000",
      installmentNumber: "1",
      dueOn: "2026-10-01",
    };
    const reversal = (amountCents: string) => ({
      ...original,
      financeEventId: "75000000-0000-4000-8000-000000000002",
      amountCents,
    });

    expect(getCashReversalStatus({ ...common, allocations: [original] })).toBeNull();
    expect(getCashReversalStatus({ ...common, allocations: [original, reversal("-1000"), reversal("-1500")] }))
      .toBe("partial");
    expect(getReversibleAllocations({ ...common, allocations: [original, reversal("-1000"), reversal("-1500")] }))
      .toMatchObject([{ maximumCents: "2500" }]);
    expect(getCashReversalStatus({ ...common, allocations: [original, reversal("-5000")] })).toBe("full");
    expect(getReversibleAllocations({ ...common, allocations: [original, reversal("-5000")] })).toEqual([]);
  });

  it("calculates reversible allocations for apply_credit events with null paymentId", () => {
    const eventId = "75000000-0000-4000-8000-000000000010";
    const creditEffectId = "65000000-0000-4000-8000-000000000010";
    const installmentId = "95000000-0000-4000-8000-000000000010";
    const original = {
      paymentId: null,
      creditEffectId,
      financeEventId: eventId,
      installmentId,
      amountCents: "4000",
      installmentNumber: "1",
      dueOn: "2026-10-15",
    };
    const reversal = {
      paymentId: null,
      creditEffectId,
      financeEventId: "75000000-0000-4000-8000-000000000011",
      installmentId,
      amountCents: "-1500",
      installmentNumber: "1",
      dueOn: "2026-10-15",
    };

    const reversible = getReversibleAllocations({
      eventId,
      eventType: "apply_credit",
      payments: [],
      allocations: [original, reversal],
    });

    expect(reversible).toEqual([{
      paymentId: null,
      creditEffectId,
      installmentId,
      installmentNumber: "1",
      dueOn: "2026-10-15",
      maximumCents: "2500",
    }]);
  });
});
