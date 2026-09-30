"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { parseBRL } from "../../lib/money";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { logActionError } from "../../lib/log";
import { ZodError } from "zod";
import {
  applyProfessionalCredit,
  approveProfessionalMeasurement,
  cancelProfessionalMeasurement,
  createProfessionalMeasurement,
  recordProfessionalAdvance,
  saveProfessionalContract,
  updateProfessionalMeasurement,
} from "./commands";

export interface ProfessionalActionState {
  error?: string;
  success?: string;
  nextIdempotencyKey?: string;
}

function value(formData: FormData, key: string) {
  const entry = formData.get(key);
  return typeof entry === "string" ? entry : "";
}

function parsedLines(formData: FormData) {
  return JSON.parse(value(formData, "lines")) as unknown;
}

function errorMessage(action: string, error: unknown) {
  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    return firstIssue ? firstIssue.message : "Revise os dados informados.";
  }
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (code === "42501") return "Obra não encontrada ou acesso não autorizado.";
  if (code === "40001") return "Os dados mudaram. Atualize a página e revise antes de continuar.";
  if (code === "23503") return "Um profissional, item ou parcela não pertence a esta obra.";
  if (code === "23514" || code === "22023") {
    return error && typeof error === "object" && "message" in error
      ? String(error.message)
      : "Revise os parâmetros e valores informados.";
  }
  if (code === "23505") return "Operação duplicada ou já processada. Atualize a página e confira os lançamentos.";
  if (code === "22003") return "Valor numérico fora dos limites permitidos. Revise os valores informados.";
  if (error instanceof SyntaxError) return "Revise as linhas informadas e tente novamente.";
  if (error instanceof RangeError || error instanceof TypeError) return "Confira os valores, datas e campos obrigatórios.";
  logActionError(action, error);
  return "Não foi possível salvar. Revise os dados e tente novamente.";
}

async function signedIn() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return error || !user ? null : supabase;
}

async function submit(
  action: string,
  workId: string,
  operation: (client: Awaited<ReturnType<typeof createSupabaseServerClient>>) => Promise<unknown>,
  success: string,
  rotateKey = false,
): Promise<ProfessionalActionState> {
  const supabase = await signedIn();
  if (!supabase) return { error: "Sua sessão expirou. Entre novamente." };
  try {
    await operation(supabase);
    revalidatePath(`/obras/${workId}`);
    revalidatePath(`/obras/${workId}/profissionais`);
    revalidatePath(`/obras/${workId}/financeiro`);
    return { success, ...(rotateKey ? { nextIdempotencyKey: randomUUID() } : {}) };
  } catch (error) {
    return { error: errorMessage(action, error) };
  }
}

export async function saveProfessionalContractAction(_state: ProfessionalActionState, formData: FormData) {
  const expectedVersionText = value(formData, "expectedVersion");
  return submit("saveProfessionalContractAction", value(formData, "workId"), (client) => saveProfessionalContract(client, {
    workId: value(formData, "workId"),
    counterpartyId: value(formData, "counterpartyId") || undefined,
    professionalName: value(formData, "professionalName"),
    specialty: value(formData, "specialty"),
    phone: value(formData, "phone") || undefined,
    email: value(formData, "email") || undefined,
    profileNotes: value(formData, "profileNotes") || undefined,
    contractId: value(formData, "contractId") || undefined,
    expectedVersion: expectedVersionText ? Number(expectedVersionText) : undefined,
    validFrom: value(formData, "validFrom"),
    validUntil: value(formData, "validUntil") || undefined,
    paymentTerms: value(formData, "paymentTerms"),
    reason: value(formData, "reason"),
    lines: parsedLines(formData),
  }), "Contrato salvo em nova versão.");
}

export async function createProfessionalMeasurementAction(_state: ProfessionalActionState, formData: FormData) {
  return submit("createProfessionalMeasurementAction", value(formData, "workId"), (client) => createProfessionalMeasurement(client, {
    workId: value(formData, "workId"),
    contractId: value(formData, "contractId"),
    measuredOn: value(formData, "measuredOn"),
    lines: parsedLines(formData),
  }), "Medição salva como rascunho.");
}

export async function updateProfessionalMeasurementAction(_state: ProfessionalActionState, formData: FormData) {
  return submit("updateProfessionalMeasurementAction", value(formData, "workId"), (client) => updateProfessionalMeasurement(client, {
    workId: value(formData, "workId"),
    contractId: value(formData, "contractId"),
    measurementId: value(formData, "measurementId"),
    expectedRevision: Number(value(formData, "expectedRevision")),
    measuredOn: value(formData, "measuredOn"),
    lines: parsedLines(formData),
  }), "Rascunho atualizado; histórico da revisão preservado.");
}

export async function approveProfessionalMeasurementAction(_state: ProfessionalActionState, formData: FormData) {
  return submit("approveProfessionalMeasurementAction", value(formData, "workId"), (client) => approveProfessionalMeasurement(client, {
    workId: value(formData, "workId"),
    measurementId: value(formData, "measurementId"),
    expectedRevision: Number(value(formData, "expectedRevision")),
    dueOn: value(formData, "dueOn"),
    idempotencyKey: value(formData, "idempotencyKey"),
  }), "Medição aprovada. Custo e conta a pagar foram registrados uma vez.", true);
}

export async function cancelProfessionalMeasurementAction(_state: ProfessionalActionState, formData: FormData) {
  return submit("cancelProfessionalMeasurementAction", value(formData, "workId"), (client) => cancelProfessionalMeasurement(client, {
    workId: value(formData, "workId"),
    measurementId: value(formData, "measurementId"),
    expectedRevision: Number(value(formData, "expectedRevision")),
    cancelledOn: value(formData, "cancelledOn"),
    reason: value(formData, "reason"),
    idempotencyKey: value(formData, "idempotencyKey"),
  }), "Medição cancelada por ajuste financeiro. O histórico foi preservado.", true);
}

export async function recordProfessionalAdvanceAction(_state: ProfessionalActionState, formData: FormData) {
  let amountCents: string;
  try {
    amountCents = parseBRL(value(formData, "amount")).toString();
  } catch (error) {
    return { error: errorMessage("recordProfessionalAdvanceAction", error) };
  }
  return submit("recordProfessionalAdvanceAction", value(formData, "workId"), (client) => recordProfessionalAdvance(client, {
    workId: value(formData, "workId"),
    contractId: value(formData, "contractId"),
    accountId: value(formData, "accountId"),
    amountCents,
    occurredOn: value(formData, "occurredOn"),
    reason: value(formData, "reason"),
    idempotencyKey: value(formData, "idempotencyKey"),
  }), "Adiantamento registrado no caixa como crédito do profissional.", true);
}

export async function applyProfessionalCreditAction(_state: ProfessionalActionState, formData: FormData) {
  let amountCents: string;
  try {
    amountCents = parseBRL(value(formData, "amount")).toString();
  } catch (error) {
    return { error: errorMessage("applyProfessionalCreditAction", error) };
  }
  return submit("applyProfessionalCreditAction", value(formData, "workId"), (client) => applyProfessionalCredit(client, {
    workId: value(formData, "workId"),
    contractId: value(formData, "contractId"),
    creditEffectId: value(formData, "creditEffectId"),
    installmentId: value(formData, "installmentId"),
    amountCents,
    occurredOn: value(formData, "occurredOn"),
    idempotencyKey: value(formData, "idempotencyKey"),
  }), "Crédito do profissional aplicado à parcela sem novo pagamento em caixa.", true);
}
