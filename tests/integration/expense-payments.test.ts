import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, getLocalCredentials, type Scenario } from "../helpers/scenario";
import type { Database } from "@/types/database.generated";
import { listPayments, registerPayment, reversePayment } from "@/modules/expenses/payments";
import { deleteExpense, listExpensesFilteredPage, markExpensePaid, saveCategory, saveExpense } from "@/modules/expenses/service";
import { buildReport } from "@/modules/reports/build-report";
import { loadReportData } from "@/modules/reports/service";
import { listProfessionals } from "@/modules/professionals/service";
import { loadPayables } from "@/modules/dashboard/service";
import { acceptInvite, createInvite } from "@/modules/sharing/service";

const TODAY = "2026-10-16";
const PAID_ON = "2026-10-01";
const READ_ONLY = "Você tem acesso somente para leitura nesta obra.";

describe("pagamento parcial: fluxo do saldo", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  const partialExpense = async (amountCents = 15_000_000, description = "Pedreiro empreitada") => {
    const saved = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents, description, paid: false, partial: true,
    });
    if (!saved.ok) throw new Error(saved.error);
    return saved.data.id;
  };
  const pay = (expenseId: string, amountCents: number, over: Record<string, unknown> = {}) =>
    registerPayment(s.userA.client, { workId: s.workA, expenseId, requestKey: randomUUID(), amountCents, paidOn: PAID_ON, ...over });
  const state = async (expenseId: string) => {
    const row = await s.userA.client.from("expenses").select("paid, paid_cents, amount_cents").eq("id", expenseId).single();
    if (row.error) throw row.error;
    return { paid: row.data.paid, paidCents: row.data.paid_cents, amountCents: row.data.amount_cents };
  };

  it("150k -> 30k -> 45k -> 75k: saldo, situação e quitação", async () => {
    const id = await partialExpense();
    expect(await state(id)).toEqual({ paid: false, paidCents: 0, amountCents: 15_000_000 });

    expect((await pay(id, 3_000_000)).ok).toBe(true);
    expect(await state(id)).toEqual({ paid: false, paidCents: 3_000_000, amountCents: 15_000_000 });

    expect((await pay(id, 4_500_000)).ok).toBe(true);
    expect(await state(id)).toEqual({ paid: false, paidCents: 7_500_000, amountCents: 15_000_000 });

    expect(await pay(id, 7_500_001)).toEqual({ ok: false, error: "O valor passa do saldo devedor." });
    expect(await state(id)).toMatchObject({ paidCents: 7_500_000 });

    expect((await pay(id, 7_500_000)).ok).toBe(true);
    expect(await state(id)).toEqual({ paid: true, paidCents: 15_000_000, amountCents: 15_000_000 });
    expect(await pay(id, 1)).toEqual({ ok: false, error: "O valor passa do saldo devedor." });
  });

  it("data no futuro e despesa comum são recusadas com mensagem", async () => {
    const id = await partialExpense(1_000_000, "Futuro");
    expect(await pay(id, 100, { paidOn: "2999-01-01" })).toEqual({ ok: false, error: "A data do pagamento não pode ser no futuro." });
    const common = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents: 5000, description: "Cimento",
    });
    if (!common.ok) throw new Error(common.error);
    expect(await pay(common.data.id, 100)).toEqual({ ok: false, error: "Esta despesa não aceita pagamento parcial." });
  });

  it("data anterior a 2000 (ex.: 0001-01-01) é recusada com mensagem", async () => {
    const id = await partialExpense(1_000_000, "Data antiga");
    expect(await pay(id, 100, { paidOn: "0001-01-01" })).toEqual({ ok: false, error: "Data do pagamento inválida." });
    expect(await state(id)).toMatchObject({ paidCents: 0 });
  });

  it("concorrência: 5 pagamentos de 10M em paralelo sobre 15M -> exatamente 1 passa", async () => {
    const id = await partialExpense(15_000_000, "Concorrente");
    const results = await Promise.all(Array.from({ length: 5 }, () => pay(id, 10_000_000)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.error === "O valor passa do saldo devedor.")).toBe(true);
    const state2 = await state(id);
    expect(state2.paidCents).toBe(10_000_000);
    expect(state2.paidCents).toBeLessThanOrEqual(state2.amountCents);
  });

  it("concorrência mista: pagamentos, estorno e troca de total em paralelo mantêm o saldo", async () => {
    const id = await partialExpense(15_000_000, "Misto");
    const seed = await pay(id, 4_000_000);
    if (!seed.ok) throw new Error(seed.error);
    const results = await Promise.all([
      ...Array.from({ length: 3 }, () => pay(id, 3_000_000)),
      reversePayment(s.userA.client, seed.data.id),
      saveExpense(s.userA.client, s.userA.id, {
        id, workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents: 9_000_000, description: "Misto", paid: false, partial: true,
      }),
    ]);
    // results[3] é o estorno (sempre ok: o seed está ativo); results[4] é a edição, que pode falhar
    // legitimamente se os pagamentos confirmados antes dela já passam de 9M.
    expect(results[3]).toMatchObject({ ok: true });
    const edit = results[4];
    expect(edit.ok || (!edit.ok && edit.error === "O valor total não pode ficar abaixo do que já foi pago.")).toBe(true);
    const list = (await listPayments(s.userA.client, id)) ?? [];
    const activeSum = list.filter((p) => p.reversed_at === null).reduce((acc, p) => acc + p.amount_cents, 0);
    const final = await state(id);
    expect(activeSum).toBeLessThanOrEqual(final.amountCents);
    expect(final.paidCents).toBe(activeSum);
  });

  it("idempotência: 5 chamadas em paralelo com a mesma chave -> uma linha e o mesmo id", async () => {
    const id = await partialExpense(15_000_000, "Clique duplo");
    const requestKey = randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () => pay(id, 1_000_000, { requestKey })));
    expect(results.every((r) => r.ok)).toBe(true);
    const ids = new Set(results.map((r) => (r.ok ? r.data.id : "")));
    expect(ids.size).toBe(1);
    const list = await listPayments(s.userA.client, id);
    expect(list).toHaveLength(1);
    expect(await state(id)).toMatchObject({ paidCents: 1_000_000 });
  });

  it("mesma chave com outro valor é recusada", async () => {
    const id = await partialExpense(15_000_000, "Chave reutilizada");
    const requestKey = randomUUID();
    expect((await pay(id, 1_000_000, { requestKey })).ok).toBe(true);
    expect(await pay(id, 2_000_000, { requestKey })).toEqual({ ok: false, error: "Este pagamento já foi enviado com outros dados. Volte e abra a despesa de novo." });
  });

  it("estorno devolve o valor ao saldo e mantém o lançamento no histórico", async () => {
    const id = await partialExpense(15_000_000, "Estorno");
    const first = await pay(id, 3_000_000);
    const second = await pay(id, 4_500_000);
    if (!first.ok || !second.ok) throw new Error("setup");

    expect((await reversePayment(s.userA.client, second.data.id)).ok).toBe(true);
    expect(await state(id)).toMatchObject({ paid: false, paidCents: 3_000_000 });

    const list = await listPayments(s.userA.client, id);
    const reversed = list?.find((p) => p.id === second.data.id);
    expect(reversed?.reversed_at).not.toBeNull();
    expect(list).toHaveLength(2);

    expect((await reversePayment(s.userA.client, second.data.id)).ok).toBe(true);
    expect(await state(id)).toMatchObject({ paidCents: 3_000_000 });
  });

  it("correção estorna o anterior e lança o novo na mesma operação", async () => {
    const id = await partialExpense(15_000_000, "Correção");
    const original = await pay(id, 3_000_000);
    if (!original.ok) throw new Error("setup");

    const corrected = await pay(id, 2_000_000, { correctsId: original.data.id });
    expect(corrected.ok).toBe(true);
    expect(await state(id)).toMatchObject({ paidCents: 2_000_000 });
    const list = await listPayments(s.userA.client, id);
    expect(list?.find((p) => p.id === original.data.id)?.reversal_reason).toBe("Corrigido");
    const correctedId = corrected.ok ? corrected.data.id : "";
    expect(list?.find((p) => p.id === correctedId)?.reversed_at).toBeNull();
  });

  it("editar o total abaixo do pago e desligar o parcial com histórico são recusados", async () => {
    const id = await partialExpense(15_000_000, "Edição");
    expect((await pay(id, 3_000_000)).ok).toBe(true);
    const below = await saveExpense(s.userA.client, s.userA.id, {
      id, workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents: 2_000_000, description: "Edição", paid: false, partial: true,
    });
    expect(below).toEqual({ ok: false, error: "O valor total não pode ficar abaixo do que já foi pago." });
    const unpartial = await saveExpense(s.userA.client, s.userA.id, {
      id, workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents: 15_000_000, description: "Edição", paid: false, partial: false, dueOn: "2026-11-01",
    });
    expect(unpartial).toEqual({ ok: false, error: "Esta despesa tem pagamentos registrados: não dá para desligar o pagamento aos poucos." });
  });

  it("despesa com histórico não pode ser excluída", async () => {
    const id = await partialExpense(15_000_000, "Com histórico");
    expect((await pay(id, 1_000_000)).ok).toBe(true);
    expect(await deleteExpense(s.userA.client, id)).toEqual({ ok: false, error: "Despesa com histórico de pagamentos não pode ser excluída." });
    expect(await state(id)).toMatchObject({ paidCents: 1_000_000 });
  });

  it("despesa antiga continua igual e markExpensePaid só vale para despesa comum", async () => {
    const paidNow = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents: 2500, description: "Antiga paga",
    });
    if (!paidNow.ok) throw new Error(paidNow.error);
    expect(await state(paidNow.data.id)).toEqual({ paid: true, paidCents: 2500, amountCents: 2500 });

    const due = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents: 4000, description: "Antiga a pagar", paid: false, dueOn: "2026-11-01",
    });
    if (!due.ok) throw new Error(due.error);
    expect(await state(due.data.id)).toEqual({ paid: false, paidCents: 0, amountCents: 4000 });
    expect(await markExpensePaid(s.userA.client, due.data.id)).toEqual({ ok: true, data: undefined });
    expect(await state(due.data.id)).toEqual({ paid: true, paidCents: 4000, amountCents: 4000 });

    const partial = await partialExpense(3000, "Parcial");
    expect((await markExpensePaid(s.userA.client, partial)).ok).toBe(false);
    expect(await state(partial)).toMatchObject({ paid: false, paidCents: 0 });
  });

  it("lista situacao=pagas inclui parcial com pagamento e exclui pendente e parcial sem pagamento", async () => {
    const withPayment = await partialExpense(8_000, "Lista parcial paga");
    expect((await pay(withPayment, 3_000)).ok).toBe(true);
    await partialExpense(8_000, "Lista parcial sem pagamento");
    const pending = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents: 5000, description: "Lista pendente", paid: false, dueOn: "2026-11-01",
    });
    if (!pending.ok) throw new Error(pending.error);

    const pagas = ((await listExpensesFilteredPage(s.userA.client, s.workA, { situation: "pagas" }))?.expenses ?? []).map((e) => e.description);
    expect(pagas).toContain("Lista parcial paga");
    expect(pagas).not.toContain("Lista parcial sem pagamento");
    expect(pagas).not.toContain("Lista pendente");

    const aPagar = ((await listExpensesFilteredPage(s.userA.client, s.workA, { situation: "a-pagar" }))?.expenses ?? []).map((e) => e.description);
    // a pagar é o saldo: a parcial com pagamento também está aqui (paid = false)
    expect(aPagar).toEqual(expect.arrayContaining(["Lista parcial paga", "Lista parcial sem pagamento", "Lista pendente"]));
  });

  it("listExpensesFilteredPage expõe partial e paid_cents", async () => {
    const id = await partialExpense(8_000, "Lista");
    expect((await pay(id, 3_000)).ok).toBe(true);
    const list = await listExpensesFilteredPage(s.userA.client, s.workA, {});
    expect(list?.expenses.find((e) => e.id === id)).toMatchObject({ paid: false, paid_cents: 3_000 });
  });
});

describe("pagamento parcial: relatórios, profissionais e resumo sem dupla contagem", () => {
  let r: Scenario;
  let partialId: string;
  let laborId: string;
  beforeAll(async () => {
    r = await createScenario();
    const pedreiro = await saveExpense(r.userA.client, r.userA.id, {
      workId: r.workA, categoryId: r.categoryA, occurredOn: PAID_ON, amountCents: 15_000_000, description: "Pedreiro empreitada", paid: false, partial: true,
    });
    if (!pedreiro.ok) throw new Error(pedreiro.error);
    partialId = pedreiro.data.id;
    const pay = await registerPayment(r.userA.client, { workId: r.workA, expenseId: partialId, requestKey: randomUUID(), amountCents: 3_000_000, paidOn: PAID_ON });
    if (!pay.ok) throw new Error(pay.error);
    const cimento = await saveExpense(r.userA.client, r.userA.id, {
      workId: r.workA, categoryId: r.categoryA, occurredOn: PAID_ON, amountCents: 2500, description: "Cimento",
    });
    if (!cimento.ok) throw new Error(cimento.error);
    const labor = await saveCategory(r.userA.client, r.userA.id, { workId: r.workA, name: "Mão de obra", kind: "labor" });
    if (!labor.ok) throw new Error(labor.error);
    const zé = await saveExpense(r.userA.client, r.userA.id, {
      workId: r.workA, categoryId: labor.data.id, occurredOn: PAID_ON, amountCents: 15_000_000, description: "Pedreiro Zé", counterparty: "Pedreiro Zé", paid: false, partial: true,
    });
    if (!zé.ok) throw new Error(zé.error);
    laborId = zé.data.id;
    const zePaid = await registerPayment(r.userA.client, { workId: r.workA, expenseId: laborId, requestKey: randomUUID(), amountCents: 3_000_000, paidOn: PAID_ON });
    if (!zePaid.ok) throw new Error(zePaid.error);
  });
  afterAll(async () => { await r?.cleanup(); });

  it("relatório soma pago pelo efetivo e a pagar pelo saldo, sem contar o total duas vezes", async () => {
    const loaded = await loadReportData(r.userA.client, r.workA, {});
    if (!loaded.ok) throw new Error(loaded.error);
    const report = buildReport({ workName: loaded.data.workName, filters: {}, categories: loaded.data.categories, expenses: loaded.data.expenses, today: TODAY });
    expect(report.totals).toEqual({ plannedCents: 0, spentCents: 30_002_500, paidCents: 6_002_500, pendingCents: 24_000_000 });
    expect(report.expenses.find((e) => e.description === "Pedreiro empreitada")?.status).toBe("Parcialmente paga");
  });

  it("filtro Pagas inclui a parcial com pagamento e soma o pago efetivo (150.000 com 30.000 pagos)", async () => {
    // pendente e parcial sem pagamento entram só para provar que ficam de fora; saem no finally (os totais dos próximos testes não mudam)
    const pending = await saveExpense(r.userA.client, r.userA.id, {
      workId: r.workA, categoryId: r.categoryA, occurredOn: PAID_ON, amountCents: 700_000, description: "Filtro pendente", paid: false, dueOn: "2026-11-01",
    });
    const unpaidPartial = await saveExpense(r.userA.client, r.userA.id, {
      workId: r.workA, categoryId: r.categoryA, occurredOn: PAID_ON, amountCents: 800_000, description: "Filtro parcial sem pagamento", paid: false, partial: true,
    });
    if (!pending.ok || !unpaidPartial.ok) throw new Error("setup");
    try {
      const loaded = await loadReportData(r.userA.client, r.workA, { situacao: "pagas" });
      if (!loaded.ok) throw new Error(loaded.error);
      const report = buildReport({ workName: loaded.data.workName, filters: { situacao: "pagas" }, categories: loaded.data.categories, expenses: loaded.data.expenses, today: TODAY });
      // lista exata: pagas (Cimento), as duas parciais com pagamento (Pedreiro empreitada e Pedreiro Zé); fora: pendente e parcial sem pagamento
      expect(report.expenses.map((e) => e.description).sort()).toEqual(["Cimento", "Pedreiro Zé", "Pedreiro empreitada"]);
      expect(report.expenses.find((e) => e.description === "Pedreiro empreitada")).toMatchObject({ status: "Parcialmente paga", amountCents: 15_000_000 });
      expect(report.totals.paidCents).toBe(6_002_500);
    } finally {
      expect((await deleteExpense(r.userA.client, pending.data.id)).ok).toBe(true);
      expect((await deleteExpense(r.userA.client, unpaidPartial.data.id)).ok).toBe(true);
    }
  });

  it("get_work_summary: payables trazem o saldo e work_category_totals bate com o relatório", async () => {
    const summary = await r.userA.client.rpc("get_work_summary", { p_work_id: r.workA });
    const data = summary.data as unknown as { payables: { description: string; amount_cents: number }[] };
    expect(data.payables.find((p) => p.description === "Pedreiro empreitada")?.amount_cents).toBe(12_000_000);
    expect(data.payables.find((p) => p.description === "Cimento")).toBeUndefined();

    const totals = await r.userA.client.from("work_category_totals").select("spent_cents, paid_cents, pending_cents").eq("work_id", r.workA);
    const sum = (key: "spent_cents" | "paid_cents" | "pending_cents") => (totals.data ?? []).reduce((acc, row) => acc + (row[key] ?? 0), 0);
    expect({ spent: sum("spent_cents"), paid: sum("paid_cents"), pending: sum("pending_cents") }).toEqual({ spent: 30_002_500, paid: 6_002_500, pending: 24_000_000 });
  });

  it("profissionais usam o saldo da despesa parcial de mão de obra", async () => {
    const res = await listProfessionals(r.userA.client, r.workA);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.find((p) => p.name === "Pedreiro Zé")).toMatchObject({ paidCents: 3_000_000, dueCents: 12_000_000, totalCents: 15_000_000 });
  });

  it("dashboard: a pagar soma os saldos", async () => {
    const payables = await loadPayables(r.userA.client, r.workA, TODAY);
    expect(payables).toMatchObject({ count: 2, totalCents: 24_000_000 });
  });
});

describe("pagamento parcial: histórico acima de 1000 lançamentos", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });

  it("listPayments lê todas as páginas (PostgREST corta em 1000) e mantém a ordem", async () => {
    const saved = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents: 2_000, description: "Muitos pagamentos", paid: false, partial: true,
    });
    if (!saved.ok) throw new Error(saved.error);
    // 1001 pagamentos de 1 centavo, em lotes (a despesa trava na fila, então o lote só acelera a ida e volta)
    for (let batch = 0; batch < 1001; batch += 25) {
      const results = await Promise.all(
        Array.from({ length: Math.min(25, 1001 - batch) }, async () => {
          for (let attempt = 0; attempt < 3; attempt++) {
            const res = await registerPayment(s.userA.client, { workId: s.workA, expenseId: saved.data.id, requestKey: randomUUID(), amountCents: 1, paidOn: PAID_ON });
            if (res.ok) return res;
            await new Promise((r) => setTimeout(r, 50));
          }
          return registerPayment(s.userA.client, { workId: s.workA, expenseId: saved.data.id, requestKey: randomUUID(), amountCents: 1, paidOn: PAID_ON });
        }),
      );
      expect(results.every((r) => r.ok)).toBe(true);
    }

    const list = await listPayments(s.userA.client, saved.data.id);
    expect(list).toHaveLength(1001);
    expect(new Set((list ?? []).map((p) => p.id)).size).toBe(1001);
    // ORDER BY paid_on, created_at, id: a mesma data, depois created_at (cronológico), depois id no empate
    for (let i = 1; i < (list ?? []).length; i++) {
      const prev = list![i - 1];
      const next = list![i];
      expect(prev.created_at <= next.created_at).toBe(true);
      if (prev.created_at === next.created_at) expect(prev.id < next.id).toBe(true);
    }
  }, 180_000);
});

describe("pagamento parcial: permissões", () => {
  let s: Scenario;
  let partialId: string;
  beforeAll(async () => {
    s = await createScenario();
    const saved = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents: 15_000_000, description: "Permissões", paid: false, partial: true,
    });
    if (!saved.ok) throw new Error(saved.error);
    partialId = saved.data.id;
    const paid = await registerPayment(s.userA.client, { workId: s.workA, expenseId: partialId, requestKey: randomUUID(), amountCents: 3_000_000, paidOn: PAID_ON });
    if (!paid.ok) throw new Error(paid.error);
  });
  afterAll(async () => { await s?.cleanup(); });

  const payIn = (client: Scenario["userA"]["client"], workId: string) =>
    registerPayment(client, { workId, expenseId: partialId, requestKey: randomUUID(), amountCents: 1_000, paidOn: PAID_ON });

  it("outro dono não registra nem vê o histórico", async () => {
    expect(await payIn(s.userB.client, s.workA)).toEqual({ ok: false, error: READ_ONLY });
    expect(await listPayments(s.userB.client, partialId)).toEqual([]);
  });

  it("acompanhante lê o histórico e não registra nem estorna", async () => {
    const invite = await createInvite(s.userA.client, s.workA, "viewer");
    if (!invite.ok) throw new Error(invite.error);
    const accepted = await acceptInvite(s.userB.client, invite.data.token);
    expect(accepted.ok).toBe(true);
    // B agora é acompanhante de A: lê o histórico, não escreve
    const history = await listPayments(s.userB.client, partialId);
    expect(history).toHaveLength(1);
    expect(await payIn(s.userB.client, s.workA)).toEqual({ ok: false, error: READ_ONLY });
    expect((await reversePayment(s.userB.client, history?.[0]?.id ?? randomUUID())).ok).toBe(false);
  });

  it("lançador não registra e não vê o histórico", async () => {
    const launcher = await s.addUser();
    const invite = await createInvite(s.userA.client, s.workA, "launcher");
    if (!invite.ok) throw new Error(invite.error);
    expect((await acceptInvite(launcher.client, invite.data.token)).ok).toBe(true);
    expect(await listPayments(launcher.client, partialId)).toEqual([]);
    expect(await payIn(launcher.client, s.workA)).toEqual({ ok: false, error: READ_ONLY });
  });

  it("lançador não muda o total de parcial com pagamento: mensagem clara", async () => {
    const launcher = await s.addUser();
    const invite = await createInvite(s.userA.client, s.workA, "launcher");
    if (!invite.ok) throw new Error(invite.error);
    expect((await acceptInvite(launcher.client, invite.data.token)).ok).toBe(true);
    // o lançador só edita o que criou (RLS): ele lança a parcial, o dono registra um pagamento, e o lançador tenta mudar o total
    const created = await saveExpense(launcher.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents: 15_000_000, description: "Lançada pelo lançador", paid: false, partial: true,
    });
    if (!created.ok) throw new Error(created.error);
    const paid = await registerPayment(s.userA.client, { workId: s.workA, expenseId: created.data.id, requestKey: randomUUID(), amountCents: 1_000_000, paidOn: PAID_ON });
    if (!paid.ok) throw new Error(paid.error);
    expect(await saveExpense(launcher.client, s.userA.id, {
      id: created.data.id, workId: s.workA, categoryId: s.categoryA, occurredOn: PAID_ON, amountCents: 16_000_000, description: "Lançada pelo lançador", paid: false, partial: true,
    })).toEqual({ ok: false, error: "Só o dono da obra altera o valor de uma despesa que já tem pagamentos." });
  });

  it("anônimo recebe erro de permissão", async () => {
    const credentials = getLocalCredentials();
    const anon = createClient<Database>(credentials.url, credentials.publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    expect((await payIn(anon, s.workA)).ok).toBe(false);
    // sem grant para anon a leitura falha: listPayments devolve null, nunca uma lista vazia
    expect(await listPayments(anon, partialId)).toBeNull();
  });
});
