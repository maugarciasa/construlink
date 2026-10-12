import { z } from "zod";
import { MAX_AMOUNT_CENTS } from "@/modules/shared/money-limits";
import { cleanName } from "./group";

export const agreementInputSchema = z.object({
  workId: z.uuid(),
  name: z.string().transform(cleanName).pipe(z.string().min(1, "Informe o nome").max(150)),
  kind: z.enum(["diaria", "empreitada"], "Escolha Diária ou Empreitada"),
  agreedCents: z
    .number("Valor inválido")
    .int("Valor inválido")
    .positive("Informe um valor maior que zero")
    .max(MAX_AMOUNT_CENTS, "Valor alto demais"),
});

export type AgreementInput = z.infer<typeof agreementInputSchema>;
