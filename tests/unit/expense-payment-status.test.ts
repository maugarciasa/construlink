import { describe, expect, it } from "vitest";
import { paidPercent, paymentSituation, SITUATION_LABEL } from "@/modules/expenses/payment-status";

describe("paymentSituation", () => {
  it("pendente sem pagamento, parcial no meio do caminho, quitada no total", () => {
    expect(paymentSituation(15_000_000, 0)).toBe("pendente");
    expect(paymentSituation(15_000_000, 3_000_000)).toBe("parcial");
    expect(paymentSituation(15_000_000, 15_000_000)).toBe("quitada");
  });
  it("rótulos em português", () => {
    expect(SITUATION_LABEL).toEqual({ pendente: "Pendente", parcial: "Parcialmente paga", quitada: "Quitada" });
  });
});

describe("paidPercent", () => {
  it("arredonda para baixo", () => {
    expect(paidPercent(15_000_000, 3_000_000)).toBe(20);
    expect(paidPercent(100, 50)).toBe(50);
    expect(paidPercent(3, 1)).toBe(33);
  });
  it("só chega a 100 quando quitada", () => {
    expect(paidPercent(100, 100)).toBe(100);
    expect(paidPercent(10_000, 9_999)).toBe(99);
    expect(paidPercent(10_000, 0)).toBe(0);
  });
});
