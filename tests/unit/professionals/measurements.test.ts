import { describe, expect, it } from "vitest";
import { calculateMeasurement, validateMeasurement } from "../../../src/modules/professionals/domain";

describe("professional measurements", () => {
  it("recognizes exact cents for unit production without floating-point arithmetic", () => {
    expect(calculateMeasurement("0.333333", "10.01")).toBe("334");
  });

  it("limits accepted quantities by unit, whole daily count, and fixed contract fraction", () => {
    expect(() => validateMeasurement({ pricingMode: "unit", requestedQuantity: "2", remainingQuantity: "1.5" })).toThrow();
    expect(() => validateMeasurement({ pricingMode: "daily", requestedQuantity: "1.5", remainingQuantity: "2" })).toThrow();
    expect(() => validateMeasurement({ pricingMode: "fixed", requestedQuantity: "1.01", remainingQuantity: "1" })).toThrow();
    expect(validateMeasurement({ pricingMode: "fixed", requestedQuantity: "0.5", remainingQuantity: "1" })).toBe("0.5");
  });
});
