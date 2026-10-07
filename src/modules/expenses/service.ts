import { dbError, fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { budgetItemInputSchema, categoryInputSchema, expenseInputSchema } from "./schema";

const firstIssue = (error: { issues: { message: string }[] }) => error.issues[0]?.message ?? "Dados inválidos";

export async function saveExpense(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = expenseInputSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { id, workId, categoryId, occurredOn, amountCents, description, counterparty, notes } = parsed.data;
  const row = {
    work_id: workId,
    category_id: categoryId,
    occurred_on: occurredOn,
    amount_cents: amountCents,
    description,
    counterparty: counterparty ?? null,
    notes: notes ?? null,
  };
  if (!id) {
    const res = await db.from("expenses").insert({ ...row, owner_id: ownerId }).select("id").single();
    return res.error ? dbError(res.error) : { ok: true, data: { id: res.data.id } };
  }
  const res = await db.from("expenses").update(row).eq("id", id).select("id");
  if (res.error) return dbError(res.error);
  if (res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: { id } };
}

export async function deleteExpense(db: Db, expenseId: string): Promise<ServiceResult> {
  const res = await db.from("expenses").delete().eq("id", expenseId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}

export async function saveCategory(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = categoryInputSchema.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { id, workId, name, kind } = parsed.data;
  if (!id) {
    const last = await db.from("categories").select("position").eq("work_id", workId).order("position", { ascending: false }).limit(1);
    const position = (last.data?.[0]?.position ?? -1) + 1;
    const res = await db.from("categories").insert({ owner_id: ownerId, work_id: workId, name, kind, position }).select("id").single();
    return res.error ? dbError(res.error) : { ok: true, data: { id: res.data.id } };
  }
  const res = await db.from("categories").update({ name, kind }).eq("id", id).select("id");
  if (res.error) return dbError(res.error);
  if (res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: { id } };
}

export async function deleteCategory(db: Db, categoryId: string): Promise<ServiceResult> {
  const res = await db.from("categories").delete().eq("id", categoryId).select("id");
  if (res.error) return dbError(res.error);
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

export async function listCounterparties(db: Db, workId: string): Promise<string[]> {
  const res = await db.from("expenses").select("counterparty").eq("work_id", workId).not("counterparty", "is", null);
  const names = new Set((res.data ?? []).map((r) => r.counterparty as string));
  return [...names].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
