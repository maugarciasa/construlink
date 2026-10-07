import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  professionalApprovalSchema,
  professionalAdvanceSchema,
  professionalCancellationSchema,
  professionalCreditApplicationSchema,
  professionalMeasurementLinesSchema,
  professionalMeasurementSchema,
  saveProfessionalContractSchema,
} from "./schemas";

type RpcClient = {
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
};

async function rpc(client: SupabaseClient, name: string, args: Record<string, unknown>) {
  const result = await (client as unknown as RpcClient).rpc(name, args);
  if (result.error) throw result.error;
  return result.data;
}

const resultObject = z.object({}).passthrough();

export async function saveProfessionalContract(client: SupabaseClient, raw: unknown) {
  const input = saveProfessionalContractSchema.parse(raw);
  return resultObject.parse(await rpc(client, "save_professional_contract", {
    p_work_id: input.workId,
    p_counterparty_id: input.counterpartyId ?? null,
    p_professional_name: input.professionalName,
    p_specialty: input.specialty,
    p_phone: input.phone || null,
    p_email: input.email || null,
    p_profile_notes: input.profileNotes || null,
    p_contract_id: input.contractId ?? null,
    p_expected_version: input.expectedVersion ?? null,
    p_valid_from: input.validFrom,
    p_valid_until: input.validUntil ?? null,
    p_payment_terms: input.paymentTerms,
    p_reason: input.reason,
    p_lines: input.lines.map(({ lineKey, scopeItemId, pricingMode, quantity, unitPrice, notes }) => ({
      ...(lineKey ? { lineKey } : {}),
      scopeItemId,
      pricingMode,
      quantity,
      unitPrice,
      ...(notes ? { notes } : {}),
    })),
  }));
}

export async function createProfessionalMeasurement(client: SupabaseClient, raw: unknown) {
  const input = professionalMeasurementSchema.parse(raw);
  return resultObject.parse(await rpc(client, "create_professional_measurement", {
    p_work_id: input.workId,
    p_contract_id: input.contractId,
    p_measured_on: input.measuredOn,
    p_lines: professionalMeasurementLinesSchema.parse(input.lines),
  }));
}

export async function updateProfessionalMeasurement(client: SupabaseClient, raw: unknown) {
  const input = professionalMeasurementSchema.parse(raw);
  if (!input.measurementId || !input.expectedRevision) throw new TypeError("Rascunho e revisão são obrigatórios.");
  return resultObject.parse(await rpc(client, "update_professional_measurement", {
    p_work_id: input.workId,
    p_measurement_id: input.measurementId,
    p_expected_revision: input.expectedRevision,
    p_measured_on: input.measuredOn,
    p_lines: professionalMeasurementLinesSchema.parse(input.lines),
  }));
}

export async function approveProfessionalMeasurement(client: SupabaseClient, raw: unknown) {
  const input = professionalApprovalSchema.parse(raw);
  return resultObject.parse(await rpc(client, "approve_professional_measurement", {
    p_work_id: input.workId,
    p_measurement_id: input.measurementId,
    p_expected_revision: input.expectedRevision,
    p_due_on: input.dueOn,
    p_idempotency_key: input.idempotencyKey,
  }));
}

export async function cancelProfessionalMeasurement(client: SupabaseClient, raw: unknown) {
  const input = professionalCancellationSchema.parse(raw);
  return resultObject.parse(await rpc(client, "cancel_professional_measurement", {
    p_work_id: input.workId,
    p_measurement_id: input.measurementId,
    p_expected_revision: input.expectedRevision,
    p_cancelled_on: input.cancelledOn,
    p_reason: input.reason,
    p_idempotency_key: input.idempotencyKey,
  }));
}

export async function recordProfessionalAdvance(client: SupabaseClient, raw: unknown) {
  const input = professionalAdvanceSchema.parse(raw);
  return resultObject.parse(await rpc(client, "record_professional_advance", {
    p_work_id: input.workId,
    p_contract_id: input.contractId,
    p_account_id: input.accountId,
    p_amount_cents: input.amountCents,
    p_occurred_on: input.occurredOn,
    p_reason: input.reason,
    p_idempotency_key: input.idempotencyKey,
  }));
}

export async function applyProfessionalCredit(client: SupabaseClient, raw: unknown) {
  const input = professionalCreditApplicationSchema.parse(raw);
  return resultObject.parse(await rpc(client, "apply_professional_credit", {
    p_work_id: input.workId,
    p_contract_id: input.contractId,
    p_credit_effect_id: input.creditEffectId,
    p_installment_id: input.installmentId,
    p_amount_cents: input.amountCents,
    p_occurred_on: input.occurredOn,
    p_idempotency_key: input.idempotencyKey,
  }));
}
