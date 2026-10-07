import { z } from "zod";

export const workInputSchema = z.object({ name: z.string().trim().min(1, "Informe o nome da obra").max(120) });
export type WorkInput = z.infer<typeof workInputSchema>;
