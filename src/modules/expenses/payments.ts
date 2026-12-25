import { z } from "zod";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";
import { ARCHIVED_WORK_ERROR } from "@/modules/works/archived";
import { validationFailure } from "@/modules/shared/field-errors";
import { readAllPages } from "@/modules/shared/pagination";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { paymentInputSchema } from "./schema";

export const PAYMENT_COLUMNS = "id, paid_on, amount_cents, method, description, notes, corrects_id, created_at, reversed_at, reversal_reason";

/** Mensagens por `hint` estável que o banco devolve (ver migration de pagamento parcial). */
const HINT_ERRORS: Record<string, string> = {
  exceeds_balance: "O valor passa do saldo devedor.",
  not_partial: "Esta despesa não aceita pagamento parcial.",
  archived_work: ARCHIVED_WORK_ERROR,
  already_reversed: "Este pagamento já foi estornado.",
  request_key_reused: "Este pagamento já foi enviado com outros dados. Volte e abra a despesa de novo.",
  future_date: "A data do pagamento não pode ser no futuro.",
  invalid_date: "Data do pagamento inválida.",
};

function paymentError(error: { code?: string; hint?: string | null }): string {
  const byHint = error.hint ? HINT_ERRORS[error.hint] : undefined;
  if (byHint) return byHint;
  if (error.code === "42501") return READ_ONLY_ERROR;
  if (error.code === "22023") return "Dados do pagamento inválidos.";
  return GENERIC_ERROR;
}

/** Registra um pagamento (ou o corrige, com correctsId). Repetir a mesma requestKey devolve o mesmo id. */
export async function registerPayment(db: Db, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = paymentInputSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const p = parsed.data;
  const res = await db.rpc("register_expense_payment", {
    p_expense_id: p.expenseId,
    p_request_key: p.requestKey,
    p_amount_cents: p.amountCents,
    p_paid_on: p.paidOn,
    p_method: p.method,
    p_description: p.description,
    p_notes: p.notes,
    p_corrects_id: p.correctsId,
  });
  if (res.error) return fail(paymentError(res.error));
  if (!res.data) return fail(GENERIC_ERROR);
  return { ok: true, data: { id: res.data } };
}

/** Estorna um lançamento: ele continua no histórico, marcado. Repetir não é erro. */
export async function reversePayment(db: Db, paymentId: string): Promise<ServiceResult> {
  const parsed = z.uuid().safeParse(paymentId);
  if (!parsed.success) return fail("Pagamento inválido.");
  const res = await db.rpc("reverse_expense_payment", { p_payment_id: parsed.data });
  if (res.error) return fail(paymentError(res.error));
  return { ok: true, data: undefined };
}

/** Histórico da despesa em ordem cronológica, em todas as páginas. Null se a leitura falhar. */
export async function listPayments(db: Db, expenseId: string) {
  return readAllPages((from, to) =>
    db
      .from("expense_payments")
      .select(PAYMENT_COLUMNS)
      .eq("expense_id", expenseId)
      .order("paid_on", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
}
