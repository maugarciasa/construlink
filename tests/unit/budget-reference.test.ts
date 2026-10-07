import { describe, expect, it } from "vitest";
import { budgetLineSnapshotSchema, compareReferenceCandidate } from "../../src/modules/budget/schema";

const line = {
  line_id: "23000000-0000-4000-8000-000000000001",
  scope_item_id: "23000000-0000-4000-8000-000000000002",
  name: "Revestimento",
  item_type: "material",
  cost_domain: "construction",
  category_id: "23000000-0000-4000-8000-000000000003",
  category_name: "Acabamento",
  stage_id: null,
  stage_name: null,
  environment_id: null,
  environment_name: null,
  quantity: "2.000000",
  unit: "M2",
  unit_price: "15.000000",
  line_total_cents: "3000",
  notes: null,
};

describe("budget reference snapshot", () => {
  it("keeps the imported source price separate from the editable budget price", () => {
    const parsed = budgetLineSnapshotSchema.parse({
      ...line,
      reference: {
        item_id: "23000000-0000-4000-8000-000000000004",
        dataset_id: "23000000-0000-4000-8000-000000000005",
        version_id: "23000000-0000-4000-8000-000000000006",
        worksheet: "Custos",
        code: "TEST-001",
        description: "Revestimento sintético",
        unit: "M2",
        unit_price_cents: "1234",
      },
    });
    expect(parsed.unit_price).toBe("15.000000");
    expect(parsed.reference).toMatchObject({ code: "TEST-001", unit_price_cents: "1234" });
  });

  it("supports reference items with unit_price_cents of zero (e.g. unpriced SINAPI items)", () => {
    const parsed = budgetLineSnapshotSchema.parse({
      ...line,
      reference: {
        item_id: "23000000-0000-4000-8000-000000000004",
        dataset_id: "23000000-0000-4000-8000-000000000005",
        version_id: "23000000-0000-4000-8000-000000000006",
        worksheet: "Custos",
        code: "TEST-002",
        description: "Composição informativa",
        unit: "UN",
        unit_price_cents: "0",
      },
    });
    expect(parsed.reference?.unit_price_cents).toBe("0");
  });
});

describe("reference version comparison", () => {
  const oldReference = {
    item_id: "23000000-0000-4000-8000-000000000004",
    dataset_id: "23000000-0000-4000-8000-000000000005",
    version_id: "23000000-0000-4000-8000-000000000006",
    worksheet: "Custos",
    code: "TEST-001",
    description: "Revestimento sintético",
    unit: "M2",
    unit_price_cents: "1234",
  };

  it("suggests the exact source delta without replacing the budget price", () => {
    expect(compareReferenceCandidate({ ...line, reference: oldReference }, { code: "TEST-001", unit: "M2", unitPriceCents: "1500" }))
      .toMatchObject({ status: "available", oldPriceCents: "1234", newPriceCents: "1500", deltaCents: "266" });
  });

  it("withholds missing codes and incompatible units", () => {
    expect(compareReferenceCandidate({ ...line, reference: oldReference }, null).status).toBe("missing-code");
    expect(compareReferenceCandidate({ ...line, reference: oldReference }, { code: "TEST-001", unit: "UN", unitPriceCents: "1500" }).status)
      .toBe("incompatible-unit");
  });
});
