import { describe, expect, it } from "vitest";
import { formatRegisteredAt, paidPercent, paymentSituation, SITUATION_LABEL } from "@/modules/expenses/payment-status";

describe("formatRegisteredAt", () => {
  it("mostra data e hora de Brasília, mesmo quando o dia muda pelo fuso (UTC 02:30 = 23:30 do dia anterior)", () => {
    expect(formatRegisteredAt("2026-10-16T02:30:00.000+00:00")).toBe("15/10/2026, 23:30");
  });
});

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
