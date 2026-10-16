import { readAllPages } from "@/modules/shared/pagination";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { groupProfessionals, type LaborExpense, type Professional } from "./group";
import { agreementInputSchema } from "./schema";

/** Labor-category expenses in one query: the join with categories filters by kind. */
function laborExpenses(db: Db, workId: string): Promise<LaborExpense[] | null> {
  return readAllPages((from, to) =>
    db
      .from("expenses")
      .select("counterparty, amount_cents, paid, paid_cents, categories!inner(kind)")
      .eq("work_id", workId)
      .eq("categories.kind", "labor")
      .order("id")
      .range(from, to),
  );
}

export async function listProfessionals(db: Db, workId: string): Promise<ServiceResult<Professional[]>> {
  const [expenses, agreements] = await Promise.all([
    laborExpenses(db, workId),
    db.from("professional_agreements").select("id, name, agreed_cents, kind").eq("work_id", workId),
  ]);
  if (!expenses || agreements.error) return fail(GENERIC_ERROR);
  return { ok: true, data: groupProfessionals(expenses, agreements.data) };
}

export async function saveAgreement(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = agreementInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos");
  const { workId, name, kind, agreedCents } = parsed.data;
  const res = await db.rpc("save_professional_agreement", {
    p_work_id: workId, p_owner_id: ownerId, p_name: name, p_kind: kind, p_agreed_cents: agreedCents,
  });
  if (res.error?.code === "23505") return fail("Há combinados duplicados para este profissional. Revise os combinados antes de salvar.");
  if (res.error || !res.data) return fail(GENERIC_ERROR);
  return { ok: true, data: { id: res.data } };
}

export async function deleteAgreement(db: Db, agreementId: string): Promise<ServiceResult> {
  const res = await db.from("professional_agreements").delete().eq("id", agreementId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}
