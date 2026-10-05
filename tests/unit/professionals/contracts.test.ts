import { describe, expect, it } from "vitest";
import {
  professionalContractLineSchema,
  saveProfessionalContractSchema,
} from "../../../src/modules/professionals/schemas";

describe("professional contract schemas", () => {
  it("accepts contract line with producedQuantity for contract amendments", () => {
    const line = {
      scopeItemId: "a2000000-0000-4000-8000-000000000001",
      pricingMode: "unit" as const,
      quantity: "10",
      unitPrice: "150.00",
      notes: "Alvenaria",
      producedQuantity: "3.5",
    };
    expect(professionalContractLineSchema.safeParse(line).success).toBe(true);
  });

  it("validates full contract amendment preserving lines with production history", () => {
    const payload = {
      workId: "a1000000-0000-4000-8000-000000000001",
      contractId: "a3000000-0000-4000-8000-000000000001",
      expectedVersion: 1,
      professionalName: "João Silva",
      specialty: "Alvenaria",
      validFrom: "2026-10-01",
      paymentTerms: "30 dias após medição",
      reason: "Aditivo de escopo",
      lines: [
        {
          lineKey: "a4000000-0000-4000-8000-000000000001",
          scopeItemId: "a2000000-0000-4000-8000-000000000001",
          pricingMode: "unit" as const,
          quantity: "15",
          unitPrice: "150.00",
          producedQuantity: "5",
        },
      ],
    };
    expect(saveProfessionalContractSchema.safeParse(payload).success).toBe(true);
  });
});
