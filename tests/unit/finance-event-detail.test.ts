import { describe, expect, it } from "vitest";
import { getReversibleAllocations } from "../../src/modules/finance/event-detail";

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
      installmentId: "95000000-0000-4000-8000-000000000001",
      installmentNumber: "1",
      dueOn: "2026-10-01",
      maximumCents: "9007199254740992",
    }]);
  });
});
