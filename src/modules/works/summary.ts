import "server-only";
import { z } from "zod";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { summarizePayables } from "@/modules/dashboard/payables";
import type { Db } from "@/modules/shared/result";

const nullableNumber = z.number().nullable();
const summarySchema = z.object({
  work: z.object({ id: z.string(), name: z.string(), status: z.string(), expected_end_on: z.string().nullable(), owner_id: z.string() }),
  role: z.enum(["owner", "viewer", "launcher"]),
  categories: z.array(z.object({ category_id: z.string().nullable(), name: z.string().nullable(), spent_cents: nullableNumber, planned_cents: nullableNumber, position: nullableNumber })).nullable(),
  months: z.array(z.object({ month: z.string().nullable(), spent_cents: nullableNumber, paid_cents: nullableNumber, pending_cents: nullableNumber })).nullable(),
  categoryMonths: z.array(z.object({ category_id: z.string().nullable(), month: z.string().nullable(), spent_cents: nullableNumber })).nullable().optional(),
  payables: z.array(z.object({ id: z.string(), description: z.string(), amount_cents: z.number(), due_on: z.string().nullable() })).nullable(),
  members: z.array(z.object({ userId: z.string(), role: z.enum(["viewer", "launcher"]), joinedAt: z.string(), inviteeEmail: z.string().nullable().optional() })).nullable(),
  invites: z.array(z.object({ token: z.string(), expiresAt: z.string(), inviteeEmail: z.string().nullable().optional() })).nullable(),
  publicLinks: z.array(z.object({ token: z.string(), title: z.string().nullable(), showTotals: z.boolean(), showCategories: z.boolean(), showBudget: z.boolean(), showProgress: z.boolean(), expiresAt: z.string().nullable() })).nullable(),
});

const financial = <T>(data: T[] | null) => ({ data, error: data === null ? "Não foi possível carregar os totais." : null });
const settings = <T>(data: T[] | null) => data === null
  ? { ok: false as const, error: "Não foi possível carregar os ajustes." }
  : { ok: true as const, data };

/** One invoker RPC decides which reads are needed using the current session's membership. */
export async function loadWorkSummary(workId: string, today: string, client?: Db) {
  if (!z.uuid().safeParse(workId).success) notFound();
  const db = client ?? await createSupabaseServerClient();
  const result = await db.rpc("get_work_summary", { p_work_id: workId });
  if (result.error) throw new Error("Não foi possível carregar o resumo da obra.");
  if (result.data === null) notFound();
  const value = summarySchema.parse(result.data);
  return {
    db, work: value.work, role: value.role,
    categoryMonths: value.categoryMonths ?? null,
    data: [financial(value.categories), financial(value.months),
      value.payables === null ? null : summarizePayables(value.payables, today),
      settings(value.members?.map((m) => ({ ...m, inviteeEmail: m.inviteeEmail ?? null })) ?? null),
      settings(value.invites?.map((i) => ({ ...i, inviteeEmail: i.inviteeEmail ?? null })) ?? null),
      settings(value.publicLinks)] as const,
  };
}
