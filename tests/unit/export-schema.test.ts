import { describe, expect, it } from "vitest";
import { workExportPayloadSchema } from "../../src/modules/exports/schema";

const validPayload = {
  schemaVersion: 1,
  workId: "10000000-0000-4000-8000-000000000001",
  exportedAt: "2026-09-28 12:00:00+00",
  tables: {
    finance_events: {
      columns: ["id", "amount_cents"],
      numericColumns: ["amount_cents"],
      rows: [{ id: "20000000-0000-4000-8000-000000000001", amount_cents: "9007199254740993" }],
    },
  },
};

describe("work export payload", () => {
  it("keeps exact integer and decimal database values as strings", () => {
    const result = workExportPayloadSchema.parse(validPayload);
    expect(result.tables.finance_events?.rows[0]?.amount_cents).toBe("9007199254740993");
  });

  it("rejects numeric JSON values in database numeric columns", () => {
    const invalid = structuredClone(validPayload);
    (invalid.tables.finance_events.rows[0] as Record<string, unknown>).amount_cents = 9007199254740992;
    expect(workExportPayloadSchema.safeParse(invalid).success).toBe(false);
  });
});
