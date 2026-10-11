import { describe, expect, it } from "vitest";
import { measurementAmount } from "@/modules/measurements/amount";

describe("measurementAmount", () => {
  it("diferença entre acumulados arredondados: a soma fecha o combinado", () => {
    const agreed = 1_000_01; // R$ 1.000,01
    for (const steps of [[33, 66, 100], [1, 2, 3, 50, 99, 100], [100]]) {
      let prev = 0;
      let total = 0;
      for (const pct of steps) {
        total += measurementAmount(agreed, prev, pct);
        prev = pct;
      }
      expect(total).toBe(agreed);
    }
  });

  it("valores simples", () => {
    expect(measurementAmount(900_000, 0, 30)).toBe(270_000);
    expect(measurementAmount(900_000, 30, 100)).toBe(630_000);
  });

  it("meio centavo arredonda para cima", () => expect(measurementAmount(1, 0, 50)).toBe(1));

  it("valor alto não perde precisão", () => expect(measurementAmount(100_000_000_000, 0, 33)).toBe(33_000_000_000));

  it("recusa percentual que não avança, passa de 100 ou não é inteiro", () => {
    expect(() => measurementAmount(100, 50, 50)).toThrow();
    expect(() => measurementAmount(100, 60, 50)).toThrow();
    expect(() => measurementAmount(100, 0, 101)).toThrow();
    expect(() => measurementAmount(100, -1, 10)).toThrow();
    expect(() => measurementAmount(100, 0, 10.5)).toThrow();
  });
});
