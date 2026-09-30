import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const cents = z.string().regex(/^-?(0|[1-9]\d*)$/);
const uuid = z.uuid();
const date = z.iso.date();

const responseSchema = z.object({
  commitments: z.array(z.object({
    id: uuid,
    operationItemId: uuid,
    quantityDelta: z.string(),
    amountDeltaCents: cents,
    occurredOn: date,
  }).strict()),
  recognitions: z.array(z.object({
    id: uuid,
    operationItemId: uuid,
    quantityDelta: z.string(),
    amountDeltaCents: cents,
    occurredOn: date,
  }).strict()),
  payments: z.array(z.object({
    id: uuid,
    sourceKind: z.enum(["cash", "bank_direct"]),
    amountCents: cents,
    paidOn: date,
    reference: z.string().nullable(),
  }).strict()),
  adjustments: z.array(z.object({
    id: uuid,
    installmentId: uuid,
    amountDeltaCents: cents.nullable(),
    reason: z.string(),
    createdAt: z.string(),
  }).strict()),
  allocations: z.array(z.object({
    paymentId: uuid.nullable(),
    creditEffectId: uuid.nullable().optional(),
    financeEventId: uuid,
    installmentId: uuid,
    amountCents: cents,
    installmentNumber: z.string(),
    dueOn: date,
  }).strict()),
  creditEffects: z.array(z.object({
    id: uuid,
    sourceEffectId: uuid.nullable(),
    effectType: z.string(),
    deltaCents: cents,
    reason: z.string(),
  }).strict()).optional(),
}).strict();

export type FinancialEventDetail = z.infer<typeof responseSchema>;

type RpcClient = {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
};

export async function fetchFinancialEventDetail(
  client: SupabaseClient,
  workId: string,
  eventId: string,
): Promise<FinancialEventDetail> {
  const rpcClient = client as unknown as RpcClient;
  const { data, error } = await rpcClient.rpc("financial_event_detail", {
    p_work_id: uuid.parse(workId),
    p_event_id: uuid.parse(eventId),
  });
  if (error) throw error;
  return responseSchema.parse(data);
}

type PaymentReference = Pick<FinancialEventDetail["payments"][number], "id" | "sourceKind">;
type AllocationReference = Pick<FinancialEventDetail["allocations"][number],
  "paymentId" | "creditEffectId" | "financeEventId" | "installmentId" | "amountCents" | "installmentNumber" | "dueOn">;

export function getCashReversalStatus(input: {
  eventId: string;
  eventType: string;
  payments: PaymentReference[];
  allocations: AllocationReference[];
}): "partial" | "full" | null {
  if (!["pay", "record_expense"].includes(input.eventType)) return null;
  const cashPaymentIds = new Set(input.payments
    .filter((payment) => payment.sourceKind === "cash")
    .map((payment) => payment.id));
  let original = BigInt(0);
  let net = BigInt(0);

  for (const allocation of input.allocations) {
    if (!allocation.paymentId || !cashPaymentIds.has(allocation.paymentId)) continue;
    const amount = BigInt(allocation.amountCents);
    net += amount;
    if (allocation.financeEventId === input.eventId && amount > BigInt(0)) original += amount;
  }

  if (original === BigInt(0) || net >= original) return null;
  return net > BigInt(0) ? "partial" : "full";
}

export type ReversibleAllocation = {
  paymentId: string | null;
  creditEffectId: string | null;
  installmentId: string;
  installmentNumber: string;
  dueOn: string;
  maximumCents: string;
};

export function getReversibleAllocations(input: {
  eventId: string;
  eventType: string;
  payments: PaymentReference[];
  allocations: AllocationReference[];
}): ReversibleAllocation[] {
  if (!["pay", "record_expense", "apply_credit"].includes(input.eventType)) return [];

  if (input.eventType === "apply_credit") {
    const groups = new Map<string, { original: bigint; net: bigint; allocation: AllocationReference }>();
    for (const allocation of input.allocations) {
      if (allocation.paymentId !== null) continue;
      const key = `${allocation.creditEffectId ?? "credit"}:${allocation.installmentId}`;
      const group = groups.get(key) ?? { original: BigInt(0), net: BigInt(0), allocation };
      const amount = BigInt(allocation.amountCents);
      group.net += amount;
      if (allocation.financeEventId === input.eventId && amount > BigInt(0)) group.original += amount;
      groups.set(key, group);
    }
    return [...groups.values()].flatMap(({ allocation, original, net }) => {
      const maximum = net > original ? original : net;
      return maximum > BigInt(0) ? [{
        paymentId: null,
        creditEffectId: allocation.creditEffectId ?? null,
        installmentId: allocation.installmentId,
        installmentNumber: allocation.installmentNumber,
        dueOn: allocation.dueOn,
        maximumCents: maximum.toString(),
      }] : [];
    });
  }

  const cashPaymentIds = new Set(input.payments
    .filter((payment) => payment.sourceKind === "cash")
    .map((payment) => payment.id));
  const groups = new Map<string, { original: bigint; net: bigint; allocation: AllocationReference }>();

  for (const allocation of input.allocations) {
    if (!allocation.paymentId || !cashPaymentIds.has(allocation.paymentId)) continue;
    const key = `${allocation.paymentId}:${allocation.installmentId}`;
    const group = groups.get(key) ?? { original: BigInt(0), net: BigInt(0), allocation };
    const amount = BigInt(allocation.amountCents);
    group.net += amount;
    if (allocation.financeEventId === input.eventId && amount > BigInt(0)) group.original += amount;
    groups.set(key, group);
  }

  return [...groups.values()].flatMap(({ allocation, original, net }) => {
    const maximum = net > original ? original : net;
    return maximum > BigInt(0) ? [{
      paymentId: allocation.paymentId,
      creditEffectId: null,
      installmentId: allocation.installmentId,
      installmentNumber: allocation.installmentNumber,
      dueOn: allocation.dueOn,
      maximumCents: maximum.toString(),
    }] : [];
  });
}
