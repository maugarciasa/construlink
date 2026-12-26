import { describe, expect, it } from "vitest";
import { addDaysISO } from "@/lib/dates";
import { paymentBadge, summarizePayables } from "@/modules/dashboard/payables";

const row = (id: string, amount_cents: number, due_on: string | null) => ({ id, description: id, amount_cents, due_on });

describe("summarizePayables", () => {
  const today = "2026-10-07";

  it("empty list", () => {
    expect(summarizePayables([], today)).toEqual({ totalCents: 0, count: 0, overdue: [], upcoming: [] });
  });

  it("sums all pending, counts overdue and lists the next 7 days in order", () => {
    const s = summarizePayables(
      [row("sem-data", 100, null), row("vencida", 200, "2026-10-06"), row("dia-14", 300, "2026-10-14"), row("hoje", 400, today), row("dia-15", 500, "2026-10-15")],
      today,
    );
    expect(s.totalCents).toBe(1500);
    expect(s.count).toBe(5);
    expect(s.overdue.map((r) => r.id)).toEqual(["vencida"]);
    expect(s.upcoming.map((r) => r.id)).toEqual(["hoje", "dia-14"]);
  });

  it("lists overdue from the oldest, across years, and never counts today as overdue", () => {
    const s = summarizePayables([row("ontem", 100, "2026-10-06"), row("ano-passado", 200, "2025-12-30"), row("hoje", 300, today)], today);
    expect(s.overdue.map((r) => r.id)).toEqual(["ano-passado", "ontem"]);
    expect(s.upcoming.map((r) => r.id)).toEqual(["hoje"]);
  });

  it("addDaysISO crosses months and years", () => {
    expect(addDaysISO("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDaysISO("2028-02-25", 7)).toBe("2028-03-03");
  });

  it("paymentBadge: paid, no due date, overdue, due today and later", () => {
    expect(paymentBadge(true, "2026-10-01", today)).toBeNull();
    expect(paymentBadge(false, null, today)).toEqual({ label: "A pagar", variant: "warning" });
    expect(paymentBadge(false, "2026-10-06", today)).toEqual({ label: "Vencida", variant: "danger" });
    expect(paymentBadge(false, today, today)).toEqual({ label: "A pagar · vence 07/10", variant: "warning" });
    expect(paymentBadge(false, "2027-01-02", today)?.label).toBe("A pagar · vence 02/01");
  });
});

describe("paymentBadge com pagamento parcial", () => {
  const today = "2026-10-07";
  it("parcial sem vencimento ou com vencimento futuro mostra Parcialmente paga", () => {
    expect(paymentBadge(false, null, today, 3_000_000)).toEqual({ label: "Parcialmente paga", variant: "warning" });
    expect(paymentBadge(false, "2026-10-20", today, 3_000_000)).toEqual({ label: "Parcialmente paga", variant: "warning" });
  });
  it("parcial vencida mostra vencida e parcialmente paga", () => {
    expect(paymentBadge(false, "2026-10-06", today, 3_000_000)).toEqual({ label: "Vencida · parcialmente paga", variant: "danger" });
  });
  it("sem pagamento nada muda", () => {
    expect(paymentBadge(false, "2026-10-20", today, 0)).toEqual({ label: "A pagar · vence 20/10", variant: "warning" });
    expect(paymentBadge(false, "2026-10-20", today)).toEqual({ label: "A pagar · vence 20/10", variant: "warning" });
  });
});
