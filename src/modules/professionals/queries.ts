import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const uuid = z.uuid();
const cents = z.string().regex(/^(?:0|[1-9]\d*)$/);
const signedCents = z.string().regex(/^(?:0|[1-9]\d*|-[1-9]\d*)$/);
const nullable = <T extends z.ZodType>(schema: T) => schema.nullable();

const overviewSchema = z.object({
  professionals: z.array(z.object({
    counterpartyId: uuid, name: z.string(), specialty: z.string(), phone: z.string().nullable(),
    email: z.string().nullable(), notes: z.string().nullable(),
  }).strict()).max(500),
  contracts: z.array(z.object({
    id: uuid, counterpartyId: uuid, professionalName: z.string(), specialty: z.string(),
    phone: z.string().nullable(), email: z.string().nullable(), profileNotes: z.string().nullable(),
    status: z.enum(["active", "closed", "cancelled"]), currentVersionNumber: z.number().int().nonnegative(),
    versionId: nullable(uuid), validFrom: z.string().nullable(), validUntil: z.string().nullable(),
    paymentTerms: z.string().nullable(), reason: z.string().nullable(), contractedCents: cents,
    versions: z.array(z.object({
      versionNumber: z.number().int().positive(), validFrom: z.string(), validUntil: z.string().nullable(),
      paymentTerms: z.string(), reason: z.string(), createdAt: z.string(), contractedCents: cents,
      lines: z.array(z.object({
        scopeItemId: uuid, scopeName: z.string(), pricingMode: z.enum(["unit", "daily", "fixed"]),
        unit: z.string(), quantity: z.string(), unitPrice: z.string(), amountCents: cents, notes: z.string().nullable(),
      }).strict()),
    }).strict()).max(500),
    lines: z.array(z.object({
      id: uuid, lineKey: uuid, scopeItemId: uuid, scopeName: z.string(),
      pricingMode: z.enum(["unit", "daily", "fixed"]), unit: z.string(), quantity: z.string(),
      unitPrice: z.string(), amountCents: cents, producedQuantity: z.string(), remainingQuantity: z.string(), notes: z.string().nullable(),
    }).strict()),
    totals: z.object({
      measurements: z.number().int().nonnegative(), acceptedCents: cents,
      advances: z.number().int().nonnegative(), advanceNetCents: signedCents,
      credits: z.number().int().nonnegative(), availableCreditCents: signedCents,
      payables: z.number().int().nonnegative(), settledCents: signedCents, openCents: signedCents,
    }).strict(),
  }).strict()).max(500),
  measurements: z.array(z.object({
    id: uuid, contractId: uuid, professionalName: z.string(), status: z.enum(["draft", "approved", "cancelled"]),
    revision: z.number().int().positive(), measuredOn: z.string(), dueOn: z.string().nullable(),
    amountCents: cents.nullable(), approvalEventId: nullable(uuid), cancellationEventId: nullable(uuid), operationId: nullable(uuid), obligationId: nullable(uuid),
    approvedBy: nullable(uuid), approvedAt: z.string().nullable(), cancelledBy: nullable(uuid), cancelledAt: z.string().nullable(),
    cancellationReason: z.string().nullable(),
    revisionHistory: z.array(z.object({ revision: z.number().int(), actorId: uuid, snapshot: z.record(z.string(), z.unknown()), createdAt: z.string() }).strict()).nullable(),
    lines: z.array(z.object({ contractLineId: uuid, scopeName: z.string(), pricingMode: z.enum(["unit", "daily", "fixed"]),
      unit: z.string(), quantity: z.string(), unitPrice: z.string(), amountCents: cents }).strict()).nullable(),
  }).strict()).max(50000),
  advances: z.array(z.object({
    id: uuid, contractId: uuid, professionalName: z.string(), occurredOn: z.string(), amountCents: cents,
    reason: z.string(), financeEventId: uuid, creditEffectId: uuid, availableCents: cents,
    reversedCents: cents.optional(), netAmountCents: cents.optional(),
  }).strict()).max(50000),
  credits: z.array(z.object({
    contractId: uuid, creditEffectId: uuid, sourceType: z.enum(["advance", "measurement_return"]),
    amountCents: cents, availableCents: cents,
  }).strict()).max(50000),
  payables: z.array(z.object({
    contractId: uuid, measurementId: uuid, professionalName: z.string(), installmentId: uuid,
    dueOn: z.string(), originalCents: cents, adjustedCents: signedCents, settledCents: signedCents, remainingCents: signedCents,
  }).strict()).max(50000),
}).strict();

type ProfessionalRpcClient = {
  rpc(name: "professional_overview", args: { p_work_id: string; p_limit_per_contract: number }): Promise<{ data: unknown; error: unknown }>;
};

export type ProfessionalOverview = z.infer<typeof overviewSchema>;

export const PROFESSIONAL_PAGE_LIMITS = [25, 50, 100] as const;
export const DEFAULT_PROFESSIONAL_PAGE_LIMIT = 50;

export function parseProfessionalPageLimit(value: string | undefined): number {
  const parsed = Number(value);
  return (PROFESSIONAL_PAGE_LIMITS as readonly number[]).includes(parsed) ? parsed : DEFAULT_PROFESSIONAL_PAGE_LIMIT;
}

export async function fetchProfessionalOverview(
  client: SupabaseClient,
  workId: string,
  limitPerContract: number = DEFAULT_PROFESSIONAL_PAGE_LIMIT,
): Promise<ProfessionalOverview> {
  const parsedId = uuid.parse(workId);
  const limit = z.number().int().min(1).max(100).parse(limitPerContract);
  const rpcClient = client as unknown as ProfessionalRpcClient;
  const { data, error } = await rpcClient.rpc("professional_overview", { p_work_id: parsedId, p_limit_per_contract: limit });
  if (error) throw error;
  return overviewSchema.parse(data);
}
