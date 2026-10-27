import { z } from "zod";
import { budgetPercent } from "@/modules/dashboard/budget-alerts";

const cents = z.number().int().nonnegative();

const publicSummarySchema = z.object({
  title: z.string().nullable(),
  workName: z.string().max(200),
  status: z.enum(["active", "archived"]),
  expectedEndOn: z.string().nullable(),
  totals: z.object({ spentCents: cents, paidCents: cents, pendingCents: cents }).optional(),
  budget: z.object({ plannedCents: cents }).optional(),
  categories: z.array(z.object({ name: z.string(), spentCents: cents, plannedCents: cents.optional() })).max(300).optional(),
  /** Último percentual do diário de obra e a data da entrada. */
  progress: z.object({ percent: z.number().int().min(0).max(100), asOf: z.string() }).optional(),
});
export type PublicSummary = z.infer<typeof publicSummarySchema>;

export function parsePublicSummary(raw: unknown): PublicSummary | null {
  const parsed = publicSummarySchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export const percentSpent = (spentCents: number, plannedCents: number) =>
  plannedCents > 0 ? budgetPercent(plannedCents, spentCents) : null;
