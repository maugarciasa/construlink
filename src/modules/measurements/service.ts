import { validationFailure } from "@/modules/shared/field-errors";
import { todayISO } from "@/lib/format";
import { saveExpense } from "@/modules/expenses/service";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { measurementAmount } from "./amount";
import { measurementInputSchema, releaseInputSchema } from "./schema";

export interface MeasurementRow {
  id: string;
  measuredOn: string;
  percentCumulative: number;
  amountCents: number;
  note: string | null;
  expenseId: string | null;
  releasedAt: string | null;
}

export interface MeasurementGroup {
  agreementId: string;
  name: string;
  kind: string;
  agreedCents: number;
  /** Maior percentual acumulado já liberado (0 quando nada foi liberado). */
  releasedPct: number;
  /** Em ordem crescente de percentual. */
  rows: MeasurementRow[];
}

const progressError = (lastPct?: number) =>
  `Informe um percentual maior que o da medição anterior${lastPct ? ` (${lastPct}%)` : ""}.`;

export async function listMeasurements(db: Db, workId: string): Promise<ServiceResult<MeasurementGroup[]>> {
  const [agreements, measurements] = await Promise.all([
    db.from("professional_agreements").select("id, name, kind, agreed_cents").eq("work_id", workId),
    db
      .from("work_measurements")
      .select("id, agreement_id, measured_on, percent_cumulative, amount_cents, note, expense_id, released_at")
      .eq("work_id", workId)
      .order("percent_cumulative"),
  ]);
  if (agreements.error || measurements.error) return fail(GENERIC_ERROR);
  const groups = agreements.data.map((a): MeasurementGroup => {
    const rows = measurements.data
      .filter((m) => m.agreement_id === a.id)
      .map((m) => ({
        id: m.id,
        measuredOn: m.measured_on,
        percentCumulative: m.percent_cumulative,
        amountCents: m.amount_cents,
        note: m.note,
        expenseId: m.expense_id,
        releasedAt: m.released_at,
      }));
    const releasedPct = Math.max(0, ...rows.filter((r) => r.releasedAt).map((r) => r.percentCumulative));
    return { agreementId: a.id, name: a.name, kind: a.kind, agreedCents: a.agreed_cents, releasedPct, rows };
  });
  return { ok: true, data: groups.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) };
}

export async function createMeasurement(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string; amountCents: number }>> {
  const parsed = measurementInputSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const { workId, agreementId, measuredOn, percentCumulative, note } = parsed.data;
  const [agreement, previous] = await Promise.all([
    db.from("professional_agreements").select("agreed_cents").eq("id", agreementId).eq("work_id", workId).maybeSingle(),
    db.from("work_measurements").select("percent_cumulative, amount_cents").eq("agreement_id", agreementId),
  ]);
  if (agreement.error || previous.error) return fail(GENERIC_ERROR);
  if (!agreement.data) return fail("Combinado não encontrado.");
  const lastPct = Math.max(0, ...previous.data.map((m) => m.percent_cumulative));
  if (percentCumulative <= lastPct) return fail(progressError(lastPct));
  // Acumulado no novo percentual menos o que já foi medido. Com o combinado inalterado é o mesmo que
  // measurementAmount(combinado, anterior, novo); se o combinado mudou, a diferença entra nesta etapa
  // e a soma das medições ainda fecha o combinado em 100%.
  const measuredCents = previous.data.reduce((sum, m) => sum + m.amount_cents, 0);
  const amountCents = measurementAmount(agreement.data.agreed_cents, 0, percentCumulative) - measuredCents;
  const BELOW_MEASURED = "O valor combinado ficou menor que o já medido. Ajuste o combinado em Profissionais.";
  if (amountCents < 0) return fail(BELOW_MEASURED);
  const res = await db
    .from("work_measurements")
    .insert({
      owner_id: ownerId,
      work_id: workId,
      agreement_id: agreementId,
      measured_on: measuredOn,
      percent_cumulative: percentCumulative,
      amount_cents: amountCents,
      note,
    })
    .select("id, amount_cents")
    .single();
  // o gatilho recalcula o valor sob o lock do combinado; P0001 e 23505: outra aba mediu primeiro
  if (res.error?.code === "P0001" && res.error.message.includes("já medido")) return fail(BELOW_MEASURED);
  if (res.error?.code === "P0001" || res.error?.code === "23505") return fail(progressError());
  if (res.error) return fail(GENERIC_ERROR);
  return { ok: true, data: { id: res.data.id, amountCents: res.data.amount_cents } };
}

const RELEASED_WITHOUT_EXPENSE = "Esta medição já foi liberada, mas a despesa dela foi excluída.";

export async function releaseMeasurement(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ expenseId: string }>> {
  const parsed = releaseInputSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const { workId, measurementId, categoryId, dueOn } = parsed.data;
  const measurement = await db
    .from("work_measurements")
    .select("agreement_id, percent_cumulative, amount_cents, expense_id, released_at")
    .eq("id", measurementId)
    .eq("work_id", workId)
    .maybeSingle();
  if (measurement.error) return fail(GENERIC_ERROR);
  if (!measurement.data) return fail("Medição não encontrada.");
  const m = measurement.data;
  // clique duplo ou outra aba: já liberada não é erro
  if (m.released_at) return m.expense_id ? { ok: true, data: { expenseId: m.expense_id } } : fail(RELEASED_WITHOUT_EXPENSE);
  if (m.amount_cents <= 0) return fail("Esta medição tem valor zero: não há pagamento a liberar.");

  const [agreement, category] = await Promise.all([
    db.from("professional_agreements").select("name").eq("id", m.agreement_id).maybeSingle(),
    db.from("categories").select("kind").eq("id", categoryId).eq("work_id", workId).maybeSingle(),
  ]);
  if (agreement.error || category.error || !agreement.data) return fail(GENERIC_ERROR);
  if (category.data?.kind !== "labor") return fail("Escolha uma categoria de mão de obra.");

  const name = agreement.data.name;
  // A chave de criação é o id da medição: repetir (clique duplo, resposta perdida) devolve a mesma despesa.
  const saved = await saveExpense(db, ownerId, {
    workId,
    categoryId,
    occurredOn: todayISO(),
    amountCents: m.amount_cents,
    description: `Medição ${m.percent_cumulative}% · ${name}`,
    counterparty: name,
    paid: false,
    dueOn,
    creationKey: measurementId,
  });
  let expenseId = saved.ok ? saved.data.id : null;
  if (!saved.ok) {
    // tentativa anterior (outro dia ou outro vencimento) criou a despesa e não chegou a marcar a medição
    const earlier = await db.from("expense_creation_requests").select("expense_id").eq("creation_key", measurementId).maybeSingle();
    expenseId = earlier.data?.expense_id ?? null;
    if (!expenseId) return saved;
  }

  const marked = await db
    .from("work_measurements")
    .update({ expense_id: expenseId, released_at: new Date().toISOString() })
    .eq("id", measurementId)
    .is("released_at", null)
    .select("id");
  if (marked.error) return fail(GENERIC_ERROR);
  if (marked.data.length === 0) {
    // a outra chamada marcou primeiro: vale a despesa que ficou gravada nela
    const current = await db.from("work_measurements").select("expense_id").eq("id", measurementId).maybeSingle();
    return current.data?.expense_id ? { ok: true, data: { expenseId: current.data.expense_id } } : fail(GENERIC_ERROR);
  }
  return { ok: true, data: { expenseId: expenseId as string } };
}

/** Só a última medição do combinado, e só se ainda não foi liberada: as seguintes dependem dela para o valor. */
export async function deleteMeasurement(db: Db, workId: string, measurementId: string): Promise<ServiceResult> {
  const measurement = await db
    .from("work_measurements")
    .select("agreement_id, percent_cumulative, released_at")
    .eq("id", measurementId)
    .eq("work_id", workId)
    .maybeSingle();
  if (measurement.error || !measurement.data) return fail(GENERIC_ERROR);
  if (measurement.data.released_at) return fail("Medição liberada não pode ser excluída.");
  const later = await db
    .from("work_measurements")
    .select("id")
    .eq("agreement_id", measurement.data.agreement_id)
    .gt("percent_cumulative", measurement.data.percent_cumulative)
    .limit(1);
  if (later.error) return fail(GENERIC_ERROR);
  if (later.data.length > 0) return fail("Só a última medição do profissional pode ser excluída.");
  const res = await db.from("work_measurements").delete().eq("id", measurementId).is("released_at", null).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}