import { z } from "zod";
import { isISODate } from "@/lib/dates";
import { MAX_AMOUNT_CENTS } from "@/modules/shared/money-limits";

export const receiptExtractionOutputSchema = z.object({
  counterpartyName: z.string().nullable().transform((value) => (value?.trim().slice(0, 150) || null)),
  issueDate: z.string().nullable().transform((value) => (value && isISODate(value) ? value : null)),
  totalCents: z.number().int().positive().max(MAX_AMOUNT_CENTS),
  description: z.string().nullable().transform((value) => (value?.trim().slice(0, 200) || null)),
});

export type ReceiptExtractionOutput = z.infer<typeof receiptExtractionOutputSchema>;

export const receiptExtractionJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["counterpartyName", "issueDate", "totalCents", "description"],
  properties: {
    counterpartyName: {
      type: ["string", "null"],
      description: "Nome ou razão social do estabelecimento emissor, ou null",
    },
    issueDate: {
      type: ["string", "null"],
      description: "Data de emissão no formato YYYY-MM-DD, ou null",
    },
    totalCents: {
      type: "integer",
      description: "Valor total líquido da nota ou cupom fiscal em centavos inteiros",
    },
    description: {
      type: ["string", "null"],
      description: "Resumo curto dos itens comprados, em português, até 200 caracteres, ou null",
    },
  },
} as const;
