import { z } from "zod";
import { validationFailure } from "@/modules/shared/field-errors";
import { addDaysISO, monthlyDueDates, monthRange } from "@/lib/dates";
import { DUPLICATE_WINDOW_DAYS, isPossibleDuplicate } from "./duplicates";
import { splitInstallments } from "@/lib/money";
import { readAllPages } from "@/modules/shared/pagination";
import { dbError, fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { budgetItemInputSchema, categoryInputSchema, expenseInputSchema } from "./schema";

// 23503 on expenses: the category or the work was deleted in another tab.
const EXPENSE_ERRORS = { "23503": "A categoria ou a obra não existe mais. Recarregue a página." };
// hints do gatilho que derivam paid/paid_cents (migration de pagamento parcial)
const EXPENSE_HINT_ERRORS: Record<string, string> = {
  amount_below_paid: "O valor total não pode ficar abaixo do que já foi pago.",
  partial_has_payments: "Esta despesa tem pagamentos registrados: não dá para desligar o pagamento aos poucos.",
  owner_only_amount: "Só o dono da obra altera o valor de uma despesa que já tem pagamentos.",
  paid_locked: "Esta despesa já foi paga pelo dono e só ele pode alterá-la.",
};
const expenseWriteError = (error: { code?: string; hint?: string | null; message: string }) =>
  (error.hint && EXPENSE_HINT_ERRORS[error.hint]) ? fail(EXPENSE_HINT_ERRORS[error.hint]) : dbError(error, EXPENSE_ERRORS);
const CATEGORY_ERRORS = { "23505": "Categoria já existe", "23503": "Categoria tem despesas" };
export const MAX_CATEGORIES_PER_WORK = 200;

/** Corta por code point: cortar no meio de um emoji deixa surrogate solto e o Postgres recusa a linha. */
function installmentDescription(description: string, number: number, count: number): string {
  const room = 200 - ` (${count}/${count})`.length;
  let head = "";
  for (const char of description) {
    if (head.length + char.length > room) break;
    head += char;
  }
  return `${head} (${number}/${count})`;
}

export async function saveExpense(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = expenseInputSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const { id, creationKey, workId, categoryId, occurredOn, amountCents, description, counterparty, notes, paid, partial, dueOn, installments } = parsed.data;
  const row = {
    work_id: workId,
    category_id: categoryId,
    occurred_on: occurredOn,
    amount_cents: amountCents,
    description,
    counterparty: counterparty ?? null,
    notes: notes ?? null,
    // pagamento aos poucos: ainda não está pago; o saldo vem dos lançamentos
    paid: partial ? false : paid,
    due_on: dueOn ?? null,
  };
  // partial só vai no payload quando true: retentativa offline de um comando antigo tem o mesmo jsonb
  const created = partial ? { ...row, partial: true } : row;
  // Parcelas só nascem na criação: reenviar a compra com id (foto que falhou) gravaria o total na parcela 1.
  if (id && installments > 1) return fail("Esta compra parcelada já foi salva. Para anexar a foto, abra a parcela 1 na lista de despesas.");
  if (!id && installments > 1) {
    let amounts: bigint[];
    try {
      amounts = splitInstallments(BigInt(amountCents), installments);
    } catch {
      return fail("Valor pequeno demais para tantas parcelas");
    }
    let dues: string[];
    try {
      dues = monthlyDueDates(dueOn ?? occurredOn, installments);
    } catch {
      return fail("Vencimento fora do período aceito");
    }
    if (creationKey) {
      const res = await db.rpc("create_expense_once", {
        p_creation_key: creationKey,
        p_rows: amounts.map((amount, i) => ({
          ...row,
          amount_cents: Number(amount),
          description: installmentDescription(description, i + 1, installments),
          due_on: dues[i],
        })),
      });
      return res.error || !res.data ? fail(GENERIC_ERROR) : { ok: true, data: { id: res.data } };
    }
    const group = crypto.randomUUID();
    // one INSERT statement: Postgres applies all rows or none
    const res = await db
      .from("expenses")
      .insert(
        amounts.map((amount, i) => ({
          ...row,
          owner_id: ownerId,
          amount_cents: Number(amount),
          description: installmentDescription(description, i + 1, installments),
          due_on: dues[i],
          installment_group: group,
          installment_number: i + 1,
          installment_count: installments,
        })),
      )
      .select("id, installment_number");
    if (res.error) return dbError(res.error, EXPENSE_ERRORS);
    const first = res.data.find((r) => r.installment_number === 1) ?? res.data[0];
    return first ? { ok: true, data: { id: first.id } } : fail(GENERIC_ERROR);
  }
  if (!id) {
    if (creationKey) {
      const res = await db.rpc("create_expense_once", { p_creation_key: creationKey, p_rows: [created] });
      return res.error || !res.data ? fail(GENERIC_ERROR) : { ok: true, data: { id: res.data } };
    }
    const res = await db.from("expenses").insert({ ...created, owner_id: ownerId }).select("id").single();
    return res.error ? dbError(res.error, EXPENSE_ERRORS) : { ok: true, data: { id: res.data.id } };
  }
  const res = await db.from("expenses").update({ ...row, partial }).eq("id", id).select("id");
  if (res.error) return expenseWriteError(res.error);
  if (res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: { id } };
}

export async function findPossibleDuplicate(
  db: Db,
  q: { workId: string; amountCents: number; occurredOn: string; counterparty?: string; ignoreId?: string },
): Promise<{ id: string; description: string } | null> {
  let query = db
    .from("expenses")
    .select("id, description, counterparty, occurred_on")
    .eq("work_id", q.workId)
    .eq("amount_cents", q.amountCents)
    .gte("occurred_on", addDaysISO(q.occurredOn, -DUPLICATE_WINDOW_DAYS))
    .lte("occurred_on", addDaysISO(q.occurredOn, DUPLICATE_WINDOW_DAYS));
  if (q.ignoreId) query = query.neq("id", q.ignoreId);
  const res = await query;

  const hit = (res.data ?? []).find((r) =>
    isPossibleDuplicate(
      { amountCents: q.amountCents, occurredOn: q.occurredOn, counterparty: q.counterparty },
      { amountCents: q.amountCents, occurredOn: r.occurred_on, counterparty: r.counterparty },
    ));
  return hit ? { id: hit.id, description: hit.description } : null;
}

export async function findDuplicateReceipt(
  db: Db,
  workId: string,
  sha256: string,
  ignoreExpenseId?: string,
): Promise<{ id: string; description: string } | null> {
  let query = db
    .from("receipts")
    .select("expense_id, expenses!inner(id, description, work_id)")
    .eq("content_sha256", sha256)
    .eq("expenses.work_id", workId)
    .limit(1);
  if (ignoreExpenseId) query = query.neq("expense_id", ignoreExpenseId);
  const res = await query;
  const raw = (res.data?.[0] as { expenses?: { id: string; description: string } | { id: string; description: string }[] } | undefined)?.expenses;
  const row = Array.isArray(raw) ? raw[0] : raw;
  return row ? { id: row.id, description: row.description } : null;
}

const MEASUREMENT_EXPENSE = "Esta despesa é o pagamento de uma medição liberada e não pode ser excluída.";

export async function deleteExpense(db: Db, expenseId: string): Promise<ServiceResult> {
  // Medição liberada guarda o vínculo (FK on delete set null) e não pode ser excluída: sem a despesa ela ficaria sem saída.
  const linked = await db.from("work_measurements").select("id", { count: "exact", head: true }).eq("expense_id", expenseId).not("released_at", "is", null);
  if (linked.error) return fail(GENERIC_ERROR);
  if ((linked.count ?? 0) > 0) return fail(MEASUREMENT_EXPENSE);
  const res = await db.from("expenses").delete().eq("id", expenseId).select("id");
  // 23503: a despesa tem lançamentos de pagamento (FK sem cascata, para manter o histórico)
  if (res.error?.code === "23503") return fail("Despesa com histórico de pagamentos não pode ser excluída.");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}

/** Marca como paga; RLS garante que só o dono altera. Repetir não é erro. Despesa parcial não passa por aqui: o saldo é dos pagamentos. */
export async function markExpensePaid(db: Db, expenseId: string): Promise<ServiceResult> {
  const res = await db.from("expenses").update({ paid: true }).eq("id", expenseId).eq("partial", false).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}

export async function saveCategory(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = categoryInputSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const { id, workId, name, kind } = parsed.data;
  if (!id) {
    const total = await db.from("categories").select("id", { count: "exact", head: true }).eq("work_id", workId);
    if (!total.error && (total.count ?? 0) >= MAX_CATEGORIES_PER_WORK) return fail(`Limite de ${MAX_CATEGORIES_PER_WORK} categorias por obra.`);
    const last = await db.from("categories").select("position").eq("work_id", workId).order("position", { ascending: false }).limit(1);
    const position = (last.data?.[0]?.position ?? -1) + 1;
    const res = await db.from("categories").insert({ owner_id: ownerId, work_id: workId, name, kind, position }).select("id").single();
    return res.error ? dbError(res.error, CATEGORY_ERRORS) : { ok: true, data: { id: res.data.id } };
  }
  const res = await db.from("categories").update({ name, kind }).eq("id", id).select("id");
  if (res.error) return dbError(res.error, CATEGORY_ERRORS);
  if (res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: { id } };
}

export async function deleteCategory(db: Db, categoryId: string): Promise<ServiceResult> {
  const res = await db.from("categories").delete().eq("id", categoryId).select("id");
  if (res.error) return dbError(res.error, CATEGORY_ERRORS);
  if (res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}

export async function saveBudgetItem(db: Db, ownerId: string, input: unknown): Promise<ServiceResult> {
  const parsed = budgetItemInputSchema.safeParse(input);
  if (!parsed.success) return fail("Valor previsto inválido");
  const { workId, categoryId, plannedCents } = parsed.data;
  const res = await db
    .from("budget_items")
    .upsert({ owner_id: ownerId, work_id: workId, category_id: categoryId, planned_cents: plannedCents }, { onConflict: "work_id,category_id" });
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: undefined };
}

const EXPENSE_COLUMNS = "id, category_id, amount_cents, counterparty, description, notes, occurred_on, paid, due_on, installment_number, installment_count, partial, paid_cents";

/** One expense of a work with the columns the detail page shows; `data` is null when it is not visible. */
export const getExpense = (db: Db, workId: string, expenseId: string) =>
  db.from("expenses").select(EXPENSE_COLUMNS).eq("id", expenseId).eq("work_id", workId).maybeSingle();

export async function listCounterparties(db: Db, workId: string): Promise<string[]> {
  const rows = await readAllPages((from, to) =>
    db.from("work_counterparties").select("counterparty").eq("work_id", workId).order("counterparty").range(from, to),
  );
  return (rows ?? [])
    .flatMap((row) => row.counterparty === null ? [] : [row.counterparty])
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export interface ExpenseListFilters {
  month?: string;
  categoryId?: string;
  situation?: "pagas" | "a-pagar";
}

export const EXPENSE_PAGE_SIZE = 50;
const expensePageSchema = z.object({
  expenses: z.array(z.object({
    id: z.uuid(), category_id: z.uuid(), occurred_on: z.iso.date(),
    amount_cents: z.number().int().nonnegative(), description: z.string(),
    counterparty: z.string().nullable(), paid: z.boolean(), due_on: z.iso.date().nullable(),
    partial: z.boolean(), paid_cents: z.number().int().nonnegative(),
  })).max(EXPENSE_PAGE_SIZE),
  count: z.number().int().nonnegative(), totalCents: z.number().int().nonnegative(),
  page: z.number().int().positive(),
});

/** A página e seus agregados são calculados na mesma sessão/snapshot/RLS. Null é falha, não lista vazia. */
export async function listExpensesPage(db: Db, workId: string, filters: ExpenseListFilters, requestedPage = 1) {
  const page = Number.isFinite(requestedPage) ? Math.min(2147483647, Math.max(1, Math.trunc(requestedPage))) : 1;
  const res = await db.rpc("list_expenses_page", {
    p_work_id: workId, p_month: filters.month || undefined, p_category_id: filters.categoryId,
    p_situation: filters.situation, p_page: page,
  });
  if (res.error) return null;
  const parsed = expensePageSchema.safeParse(res.data);
  return parsed.success ? parsed.data : null;
}

/** Todas as despesas da obra que batem com os filtros, sem o corte de 1000 linhas. Null se a leitura falhar. */
export async function listExpenses(db: Db, workId: string, filters: ExpenseListFilters) {
  return readAllPages((from, to) => {
    let query = db
      .from("expenses")
      .select("id, occurred_on, amount_cents, description, counterparty, category_id, paid, due_on, partial, paid_cents")
      .eq("work_id", workId);
    if (filters.month) {
      const { from: monthStart, to: monthEnd } = monthRange(filters.month);
      query = query.gte("occurred_on", monthStart).lt("occurred_on", monthEnd);
    }
    if (filters.categoryId) query = query.eq("category_id", filters.categoryId);
    // pagas: igual ao relatório, a parcial com algum pagamento entra; a pagar é o saldo (paid = false)
    if (filters.situation === "pagas") query = query.or("paid.eq.true,paid_cents.gt.0");
    else if (filters.situation) query = query.eq("paid", false);
    // a pagar: most urgent first; .order() calls stack, so the first one is the primary sort
    if (filters.situation === "a-pagar") query = query.order("due_on", { ascending: true, nullsFirst: false });
    return query
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
  });
}