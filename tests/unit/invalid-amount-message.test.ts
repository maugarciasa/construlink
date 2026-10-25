import { describe, expect, it } from "vitest";
import { brlToCents } from "@/lib/form";
import { offerInputSchema } from "@/modules/quotes/schema";
import { INVALID_AMOUNT_MESSAGE } from "@/modules/shared/money-limits";

describe("valor digitado com ponto nos centavos", () => {
  it("segue rejeitado, agora com a dica da vírgula", () => {
    const result = offerInputSchema.safeParse({ workId: crypto.randomUUID(), quoteId: crypto.randomUUID(), supplier: "Loja", totalCents: brlToCents("1.23"), deliveryDays: null });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message)).toContain(INVALID_AMOUNT_MESSAGE);
    expect(INVALID_AMOUNT_MESSAGE).toContain("vírgula");
  });
});
