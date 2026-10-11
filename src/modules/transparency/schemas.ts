import { z } from "zod";

export const publicLinkInputSchema = z.object({
  workId: z.uuid(),
  title: z.string().trim().max(80).transform((t) => t || null),
  showTotals: z.boolean(),
  showCategories: z.boolean(),
  showBudget: z.boolean(),
  showProgress: z.boolean(),
  expiresInDays: z.union([z.literal(0), z.literal(7), z.literal(30), z.literal(90)]),
}).refine((v) => v.showTotals || v.showCategories || v.showBudget || v.showProgress, { message: "Escolha pelo menos uma informação para mostrar." });
export type PublicLinkInput = z.infer<typeof publicLinkInputSchema>;
