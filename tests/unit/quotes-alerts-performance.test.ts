import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/modules/shared/result";
import { GENERIC_ERROR } from "@/modules/shared/result";
import { listQuotes, quantityText } from "@/modules/quotes/service";

const harness = vi.hoisted(() => ({
  createClient: vi.fn(),
  loadPrefs: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: harness.createClient }));
vi.mock("@/modules/notifications/service", () => ({ loadPrefs: harness.loadPrefs }));
vi.mock("@/modules/notifications/alerts-form", () => ({
  AlertsForm: (props: Record<string, unknown>) => React.createElement("pre", null, JSON.stringify(props)),
}));
import AlertsPage from "@/app/(private)/avisos/page";

function database(quotes: unknown[], offers: unknown[], errorTable?: string) {
  const from = vi.fn((table: string) => {
    const result = { data: table === "work_quotes" ? quotes : offers, error: table === errorTable ? { message: "private detail" } : null };
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), order: vi.fn(() => Promise.resolve(result)) };
    return query;
  });
  return { db: { from } as unknown as Db, from };
}
const quote = (id: string, status = "open") => ({ id, item: "Cimento", quantity: 1.25, unit: "saco", status, expense_id: null });
const offer = (id: string, quote_id: string, total_cents: number, delivery_days: number | null = null) =>
  ({ id, quote_id, supplier: id, total_cents, delivery_days, note: "Observação", chosen: id === "fast" });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("quotes: contratos e índice de propostas", () => {
  it("preserva ordem de cotações, agrupamento, desempates estáveis e metadados", async () => {
    const offers = [offer("slow", "q1", 100, null), offer("other", "q2", 5), offer("fast", "q1", 100, 2), offer("tied", "q1", 100, 2), offer("expensive", "q1", 250), offer("orphan", "missing", 1)];
    const { db, from } = database([quote("q2", "decided"), quote("q1"), quote("empty", "unknown")], offers);
    expect(await listQuotes(db, "work-1")).toEqual({ ok: true, data: [
      { id: "q2", item: "Cimento", quantity: 1.25, unit: "saco", status: "decided", expenseId: null, offers: [{ id: "other", supplier: "other", totalCents: 5, deliveryDays: null, note: "Observação", chosen: false, rank: 1, diffCents: 0 }] },
      { id: "q1", item: "Cimento", quantity: 1.25, unit: "saco", status: "open", expenseId: null, offers: [
        { id: "fast", supplier: "fast", totalCents: 100, deliveryDays: 2, note: "Observação", chosen: true, rank: 1, diffCents: 0 },
        { id: "tied", supplier: "tied", totalCents: 100, deliveryDays: 2, note: "Observação", chosen: false, rank: 2, diffCents: 0 },
        { id: "slow", supplier: "slow", totalCents: 100, deliveryDays: null, note: "Observação", chosen: false, rank: 3, diffCents: 0 },
        { id: "expensive", supplier: "expensive", totalCents: 250, deliveryDays: null, note: "Observação", chosen: false, rank: 4, diffCents: 150 },
      ] },
      { id: "empty", item: "Cimento", quantity: 1.25, unit: "saco", status: "open", expenseId: null, offers: [] },
    ] });
    expect(from.mock.results.map(({ value }) => value.eq.mock.calls)).toEqual([[["work_id", "work-1"]], [["work_id", "work-1"]]]);
    expect(offers.map(({ id }) => id)).toEqual(["slow", "other", "fast", "tied", "expensive", "orphan"]);
  });

  it("lê a chave de agrupamento uma vez por proposta, não por cotação", async () => {
    let reads = 0;
    const offers = ["q1", "q2", "q1"].map((id, index) => ({ ...offer(String(index), id, 100), get quote_id() { reads++; return id; } }));
    const { db } = database([quote("q1"), quote("q2"), quote("q3")], offers);
    const result = await listQuotes(db, "work-1");
    expect(result.ok).toBe(true);
    expect(reads).toBe(offers.length);
  });

  it.each(["work_quotes", "work_quote_offers"])("mantém erro genérico se %s falhar", async (table) => {
    const { db } = database([], [], table);
    expect(await listQuotes(db, "work-1")).toEqual({ ok: false, error: GENERIC_ERROR });
  });

  it("mantém lista vazia", async () => {
    expect(await listQuotes(database([], []).db, "work-1")).toEqual({ ok: true, data: [] });
  });

  it("reutiliza o formatador pt-BR sem reconstruí-lo por quantidade", () => {
    const constructor = vi.spyOn(Intl, "NumberFormat");
    expect([0, 1234.5, 1.23456, -2.5].map(quantityText)).toEqual(["0", "1.234,5", "1,235", "-2,5"]);
    expect(constructor).not.toHaveBeenCalled();
  });
});

describe("avisos: condição VAPID antes de I/O", () => {
  it.each([undefined, ""])("não cria cliente nem carrega preferências com VAPID=%s", async (key) => {
    vi.stubEnv("VAPID_PUBLIC_KEY", key);
    harness.createClient.mockResolvedValue({});
    harness.loadPrefs.mockResolvedValue({ daysBefore: 3, devices: 0, enabled: true });
    const html = renderToStaticMarkup(await AlertsPage());
    expect(html).toContain('role="status"');
    expect(html).toContain("Avisos indisponíveis no momento.");
    expect(html).not.toContain("<pre>");
    expect(harness.createClient).not.toHaveBeenCalled();
    expect(harness.loadPrefs).not.toHaveBeenCalled();
  });

  it("lê chave em runtime e passa preferências intactas quando configurada", async () => {
    const db = {};
    harness.createClient.mockResolvedValue(db);
    harness.loadPrefs.mockResolvedValue({ daysBefore: 7, devices: 2, enabled: false });
    vi.stubEnv("VAPID_PUBLIC_KEY", "public-key");
    const page = await AlertsPage();
    const form = page.props.children[1];
    expect(form.props).toEqual({ daysBefore: 7, devices: 2, enabled: false, vapidPublicKey: "public-key" });
    expect(harness.createClient).toHaveBeenCalledTimes(1);
    expect(harness.loadPrefs).toHaveBeenCalledExactlyOnceWith(db);
    expect(renderToStaticMarkup(page)).not.toContain("Avisos indisponíveis");
  });
});
