import { z } from "zod";

export const workInputSchema = z.object({ name: z.string().trim().min(1, "Informe o nome da obra").max(120) });
export type WorkInput = z.infer<typeof workInputSchema>;

/** Vazio limpa a previsão de término. */
export const workExpectedEndSchema = z.object({
  expectedEndOn: z.union([z.iso.date("Data inválida"), z.literal("")]).transform((value) => value || null),
});
