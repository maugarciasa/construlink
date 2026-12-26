import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { acceptInvite, createInvite } from "@/modules/sharing/service";
import { saveExpense } from "@/modules/expenses/service";
import { compareOfferWithHistory, summarizePriceHistory } from "@/modules/quotes/price-history";
import { addOffer, chooseOffer, createQuote, deleteQuote, launchChosenOffer, listQuotes, loadItemPriceHistory, loadQuoteComparisonRecords, searchWorkPriceSummary } from "@/modules/quotes/service";

describe("cotações de fornecedores", () => {
  let s: Scenario;
  let quoteId: string;
  const offers: string[] = [];
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  const launch = (dueOn = "2026-11-10") => launchChosenOffer(s.userA.client, s.userA.id, { workId: s.workA, quoteId, categoryId: s.categoryA, dueOn });

  it("cria a cotação com três propostas, ordenadas pela mais barata", async () => {
    const quote = await createQuote(s.userA.client, s.userA.id, { workId: s.workA, item: "Cimento", quantity: 50, unit: "sacos" });
    if (!quote.ok) throw new Error(quote.error);
    quoteId = quote.data.id;
    for (const [supplier, totalCents, deliveryDays] of [["Depósito A", 190_000, 3], ["Depósito B", 175_000, 7], ["Depósito C", 200_000, null]] as const) {
      const offer = await addOffer(s.userA.client, s.userA.id, { workId: s.workA, quoteId, supplier, totalCents, deliveryDays, note: "" });
      if (!offer.ok) throw new Error(offer.error);
      offers.push(offer.data.id);
    }
    const repeated = await addOffer(s.userA.client, s.userA.id, { workId: s.workA, quoteId, supplier: "Depósito A", totalCents: 1, deliveryDays: null });
    expect(repeated).toEqual({ ok: false, error: "Este fornecedor já tem proposta nesta cotação." });
    const list = await listQuotes(s.userA.client, s.workA);
    expect(list.ok && list.data.map((q) => [q.item, q.quantity, q.unit, q.status])).toEqual([["Cimento", 50, "sacos", "open"]]);
    expect(list.ok && list.data[0].offers.map((o) => [o.supplier, o.rank, o.diffCents])).toEqual([
      ["Depósito B", 1, 0],
      ["Depósito A", 2, 15_000],
      ["Depósito C", 3, 25_000],
    ]);
  });

  it("sem proposta escolhida, lançar é recusado", async () => {
    expect(await launch()).toEqual({ ok: false, error: "Escolha uma proposta antes de lançar." });
  });

  it("escolhe a segunda e depois a primeira: só uma fica escolhida", async () => {
    expect((await chooseOffer(s.userA.client, offers[1])).ok).toBe(true);
    expect((await chooseOffer(s.userA.client, offers[0])).ok).toBe(true);
    const chosen = await s.userA.client.from("work_quote_offers").select("id").eq("quote_id", quoteId).eq("chosen", true);
    expect(chosen.data).toEqual([{ id: offers[0] }]);
    const list = await listQuotes(s.userA.client, s.workA);
    expect(list.ok && list.data[0].status).toBe("decided");
  });

  it("lançar duas vezes (em paralelo e depois) cria uma só despesa a pagar com o fornecedor escolhido", async () => {
    const [x, y] = await Promise.all([launch(), launch()]);
    expect(x.ok && y.ok).toBe(true);
    const expenseId = x.ok ? x.data.expenseId : "";
    expect(y.ok && y.data.expenseId).toBe(expenseId);
    // outro vencimento depois de lançada: devolve a mesma despesa
    const again = await launch("2026-12-01");
    expect(again.ok && again.data.expenseId).toBe(expenseId);
    const expenses = await s.userA.client.from("expenses").select("id, paid, counterparty, amount_cents, due_on, description").eq("work_id", s.workA);
    expect(expenses.data).toEqual([{ id: expenseId, paid: false, counterparty: "Depósito A", amount_cents: 190_000, due_on: "2026-11-10", description: "Cimento (50 sacos)" }]);
    const list = await listQuotes(s.userA.client, s.workA);
    expect(list.ok && list.data[0].expenseId).toBe(expenseId);
    // lançada, a cotação não troca de proposta
    expect(await chooseOffer(s.userA.client, offers[1])).toEqual({ ok: false, error: "Esta cotação já foi lançada como despesa." });
  });

  it("acompanhante lista e não escolhe; lançador e estranho não listam", async () => {
    const viewer = await s.addUser();
    const launcher = await s.addUser();
    for (const [user, role] of [[viewer, "viewer"], [launcher, "launcher"]] as const) {
      const invite = await createInvite(s.userA.client, s.workA, role);
      if (!invite.ok) throw new Error(invite.error);
      expect((await acceptInvite(user.client, invite.data.token)).ok).toBe(true);
    }
    const seen = await listQuotes(viewer.client, s.workA);
    expect(seen.ok && seen.data.map((q) => [q.item, q.offers.length])).toEqual([["Cimento", 3]]);
    expect(await chooseOffer(viewer.client, offers[2])).toEqual({ ok: false, error: "Proposta não encontrada." });
    for (const user of [viewer, launcher, s.userB]) {
      expect(await launchChosenOffer(user.client, s.userA.id, { workId: s.workA, quoteId, categoryId: s.categoryA, dueOn: "2026-11-10" }))
        .toEqual({ ok: false, error: "Cotação não encontrada." });
    }
    expect((await addOffer(viewer.client, s.userA.id, { workId: s.workA, quoteId, supplier: "Do acompanhante", totalCents: 1, deliveryDays: null })).ok).toBe(false);
    expect((await deleteQuote(viewer.client, s.workA, quoteId)).ok).toBe(false);

    expect(await listQuotes(launcher.client, s.workA)).toEqual({ ok: true, data: [] });
    expect(await chooseOffer(launcher.client, offers[2])).toEqual({ ok: false, error: "Proposta não encontrada." });
    expect(await listQuotes(s.userB.client, s.workA)).toEqual({ ok: true, data: [] });
  });

  it("dono exclui a cotação; a despesa lançada continua", async () => {
    expect((await deleteQuote(s.userA.client, s.workA, quoteId)).ok).toBe(true);
    expect(await listQuotes(s.userA.client, s.workA)).toEqual({ ok: true, data: [] });
    const expenses = await s.userA.client.from("expenses").select("id").eq("work_id", s.workA);
    expect(expenses.data).toHaveLength(1);
  });

  it("carrega histórico comparativo de preços do insumo", async () => {
    // lançada mas ainda em aberto: não é "último pago"
    expect((await searchWorkPriceSummary(s.userA.client, s.workA, "Cimento"))?.lastPaid).toBeNull();
    const paid = await s.userA.client.from("expenses").update({ paid: true }).eq("work_id", s.workA);
    expect(paid.error).toBeNull();

    const history = await loadItemPriceHistory(s.userA.client, s.workA, "Cimento");
    expect(history.matchCount).toBeGreaterThanOrEqual(1);
    expect(history.lastPaid).not.toBeNull();
    expect(history.lastPaid?.amountCents).toBe(190_000);
    expect(history.lastPaid?.counterparty).toBe("Depósito A");

    const onDemand = await searchWorkPriceSummary(s.userA.client, s.workA, "Cimento");
    expect(onDemand?.matchCount).toBeGreaterThanOrEqual(1);
    expect(onDemand?.lastPaid?.amountCents).toBe(190_000);
  });

  it("compra parcelada entra na comparação pelo total: 1.100 contra 1.200 em 3x é mais barato", async () => {
    const bought = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, amountCents: 120_000, counterparty: "Madeireira", description: "Porta maciça",
      occurredOn: "2026-09-01", paid: false, dueOn: "2026-09-10", installments: 3,
    });
    if (!bought.ok) throw new Error(bought.error);
    expect((await s.userA.client.from("expenses").update({ paid: true }).eq("description", "Porta maciça (1/3)")).error).toBeNull();
    expect((await searchWorkPriceSummary(s.userA.client, s.workA, "Porta maciça"))?.lastPaid).toBeNull();
    expect((await s.userA.client.from("expenses").update({ paid: true }).like("description", "Porta maciça (%")).error).toBeNull();

    const quote = await createQuote(s.userA.client, s.userA.id, { workId: s.workA, item: "Porta maciça", quantity: 1, unit: "un" });
    if (!quote.ok) throw new Error(quote.error);
    expect((await addOffer(s.userA.client, s.userA.id, { workId: s.workA, quoteId: quote.data.id, supplier: "Outra", totalCents: 110_000, deliveryDays: null })).ok).toBe(true);
    const quotes = await listQuotes(s.userA.client, s.workA);
    if (!quotes.ok) throw new Error(quotes.error);
    const summaries = [
      await searchWorkPriceSummary(s.userA.client, s.workA, "Porta maciça"),
      await loadItemPriceHistory(s.userA.client, s.workA, "Porta maciça"),
      summarizePriceHistory("Porta maciça", await loadQuoteComparisonRecords(s.userA.client, s.workA, quotes.data.filter((q) => q.id === quote.data.id)) ?? []),
    ];
    for (const summary of summaries) {
      if (!summary) throw new Error("histórico não carregou");
      expect(summary.lastPaid?.amountCents).toBe(120_000);
      expect(compareOfferWithHistory(110_000, summary)?.percentDiff).toBe(-8);
    }
  });
});
