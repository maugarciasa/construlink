import { describe, expect, it } from "vitest";
import { measurementInputSchema, releaseInputSchema } from "@/modules/measurements/schema";
import { launchInputSchema, offerInputSchema, quoteInputSchema } from "@/modules/quotes/schema";
import { itemInputSchema, moveInputSchema } from "@/modules/stock/schema";
import { phaseInputSchema } from "@/modules/schedule/schema";
import { phaseStatus } from "@/modules/schedule/phase-status";
import { MAX_AMOUNT_CENTS } from "@/modules/shared/money-limits";

const id = "00000000-0000-4000-8000-000000000001";
const tomorrow = () => new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

describe("measurement schemas", () => {
  const base = { workId: id, agreementId: id, measuredOn: "2020-01-01", percentCumulative: 50, note: "  ok  " };
  it("accepts a valid measurement and trims the note", () => {
    expect(measurementInputSchema.parse(base).note).toBe("ok");
  });
  it.each([0, 101, 1.5])("rejects percent %s", (percentCumulative) => {
    expect(measurementInputSchema.safeParse({ ...base, percentCumulative }).success).toBe(false);
  });
  it("rejects a future date", () => {
    expect(measurementInputSchema.safeParse({ ...base, measuredOn: tomorrow() }).success).toBe(false);
  });
  it("turns an empty note into null", () => {
    expect(measurementInputSchema.parse({ ...base, note: "   " }).note).toBeNull();
  });
  it("requires a real due date to release a payment", () => {
    expect(releaseInputSchema.safeParse({ workId: id, measurementId: id, categoryId: id, dueOn: "2026-02-30" }).success).toBe(false);
    expect(releaseInputSchema.safeParse({ workId: id, measurementId: id, categoryId: id, dueOn: "2026-03-01" }).success).toBe(true);
  });
});

describe("quote schemas", () => {
  it("rejects blank items and non-positive quantities", () => {
    expect(quoteInputSchema.safeParse({ workId: id, item: " ", quantity: 1, unit: "un" }).success).toBe(false);
    expect(quoteInputSchema.safeParse({ workId: id, item: "Cimento", quantity: 0, unit: "un" }).success).toBe(false);
    expect(quoteInputSchema.safeParse({ workId: id, item: "Cimento", quantity: 10, unit: "sc" }).success).toBe(true);
    expect(quoteInputSchema.safeParse({ workId: id, item: "Cimento", quantity: 1.234, unit: "sc" }).success).toBe(true);
    expect(quoteInputSchema.safeParse({ workId: id, item: "Cimento", quantity: 0.001, unit: "sc" }).success).toBe(true);
    expect(quoteInputSchema.safeParse({ workId: id, item: "Cimento", quantity: 999_999_999, unit: "sc" }).success).toBe(true);
    expect(quoteInputSchema.safeParse({ workId: id, item: "Cimento", quantity: 0.0004, unit: "sc" }).success).toBe(false);
    expect(quoteInputSchema.safeParse({ workId: id, item: "Cimento", quantity: 1.2345, unit: "sc" }).success).toBe(false);
  });
  const offer = { workId: id, quoteId: id, supplier: "Loja", totalCents: 1000, deliveryDays: 3 };
  it("bounds the offer amount and delivery days", () => {
    expect(offerInputSchema.safeParse(offer).success).toBe(true);
    expect(offerInputSchema.safeParse({ ...offer, totalCents: MAX_AMOUNT_CENTS + 1 }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...offer, totalCents: 10.5 }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...offer, deliveryDays: 366 }).success).toBe(false);
    expect(offerInputSchema.safeParse({ ...offer, deliveryDays: null }).success).toBe(true);
  });
  it("requires a valid due date to launch", () => {
    expect(launchInputSchema.safeParse({ workId: id, quoteId: id, categoryId: id, dueOn: "amanhã" }).success).toBe(false);
  });
});

describe("stock schemas", () => {
  it("allows up to three decimals", () => {
    expect(itemInputSchema.safeParse({ workId: id, name: "Areia", unit: "m³", minQty: 1.125 }).success).toBe(true);
    expect(itemInputSchema.safeParse({ workId: id, name: "Areia", unit: "m³", minQty: 1.1255 }).success).toBe(false);
    expect(itemInputSchema.safeParse({ workId: id, name: "Areia", unit: "m³", minQty: -1 }).success).toBe(false);
  });
  const move = { workId: id, itemId: id, kind: "in" as const, qty: 2, movedOn: "2020-01-01" };
  it("validates movements", () => {
    expect(moveInputSchema.safeParse(move).success).toBe(true);
    expect(moveInputSchema.safeParse({ ...move, kind: "sideways" }).success).toBe(false);
    expect(moveInputSchema.safeParse({ ...move, qty: 0 }).success).toBe(false);
    expect(moveInputSchema.safeParse({ ...move, movedOn: tomorrow() }).success).toBe(false);
  });
});

describe("schedule", () => {
  const phase = { workId: id, name: "  Fundação ", plannedStart: "2026-01-01", plannedEnd: "2026-02-01", percentDone: 10 };
  it("cleans the name and requires end >= start", () => {
    expect(phaseInputSchema.parse(phase).name).toBe("Fundação");
    expect(phaseInputSchema.safeParse({ ...phase, plannedEnd: "2025-12-31" }).success).toBe(false);
    expect(phaseInputSchema.safeParse({ ...phase, percentDone: 101 }).success).toBe(false);
  });
  it.each([
    [{ plannedStart: "2026-01-01", plannedEnd: "2026-01-10", percentDone: 100 }, "2026-05-01", "done"],
    [{ plannedStart: "2026-01-01", plannedEnd: "2026-01-10", percentDone: 50 }, "2026-05-01", "late"],
    [{ plannedStart: "2026-01-01", plannedEnd: "2026-06-10", percentDone: 50 }, "2026-05-01", "running"],
    [{ plannedStart: "2026-07-01", plannedEnd: "2026-08-10", percentDone: 0 }, "2026-05-01", "planned"],
  ])("phaseStatus %#", (p, today, expected) => {
    expect(phaseStatus(p, today)).toBe(expected);
  });
});
