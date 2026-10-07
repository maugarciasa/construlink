import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { saveProfessionalContract } from "../../../src/modules/professionals/commands";

describe("saveProfessionalContract adapter", () => {
  it("sends the required reason and only supported contract line fields to the RPC", async () => {
    const requestRpc = vi.fn().mockResolvedValue({
      data: { contractId: "a3000000-0000-4000-8000-000000000001", versionNumber: 1 },
      error: null,
    });
    const client = { rpc: requestRpc } as unknown as SupabaseClient;

    await saveProfessionalContract(client, {
      workId: "a1000000-0000-4000-8000-000000000001",
      professionalName: "João Silva",
      specialty: "Alvenaria",
      validFrom: "2026-10-01",
      paymentTerms: "30 dias após medição",
      reason: "Contrato inicial",
      lines: [{
        lineKey: "a4000000-0000-4000-8000-000000000001",
        scopeItemId: "a2000000-0000-4000-8000-000000000001",
        pricingMode: "unit",
        quantity: "2",
        unitPrice: "100.000000",
        notes: "Execução por ambiente",
      }],
    });

    expect(requestRpc).toHaveBeenCalledWith("save_professional_contract", expect.objectContaining({
      p_payment_terms: "30 dias após medição",
      p_reason: "Contrato inicial",
      p_lines: [{
        lineKey: "a4000000-0000-4000-8000-000000000001",
        scopeItemId: "a2000000-0000-4000-8000-000000000001",
        pricingMode: "unit",
        quantity: "2",
        unitPrice: "100.000000",
        notes: "Execução por ambiente",
      }],
    }));
  });
});
