import { z } from "zod";

const injectionPatterns = [
  /\bignore\s+(?:all\s+)?(?:previous|prior|above|system|developer)\s+(?:instructions?|messages?|prompts?)\b/i,
  /\bignore\s+(?:todas\s+)?(?:as\s+)?instru(?:ções|coes)\s+(?:anteriores|do\s+sistema)\b/i,
  /\b(?:ignore|desconsidere|esqueça)\s+(?:todas\s+)?(?:as\s+)?(?:regras|instru(?:ções|coes)|mensagens)\b/i,
  /\b(?:system|developer)\s+(?:prompt|message|instructions?)\b/i,
  /\b(?:reveal|print|show|expose)\s+(?:the\s+)?(?:system|developer)\s+(?:prompt|message)\b/i,
  /\b(?:revele|mostre|imprima|exiba)\s+(?:o\s+)?(?:prompt|instru(?:ções|coes))\s+(?:do\s+sistema|de\s+desenvolvedor)\b/i,
  /\b(?:ignore|disregard)\s+(?:all\s+)?(?:rules|safeguards|policies)\b/i,
  /\b(?:jailbreak|prompt\s+injection)\b/i,
];

const cpfPattern = /\b\d{3}[.\s]?\d{3}[.\s]?\d{3}[-\s]?\d{2}\b/;
const longIdentifierPattern = /(?<!\d)(?:\d[ .-]?){9,}\d(?!\d)/;
const bankFieldPattern = /\b(?:cpf|cnpj|ag[eê]ncia|conta(?:\s+banc[aá]ria)?|dados\s+banc[aá]rios|chave\s+pix)\b/i;
const labeledBankValuePattern = /\b(?:banco|pix)\s*[:#-]\s*[^\s,;]+/i;
const emailPattern = /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/;
const linkPattern = /\b(?:https?:\/\/|www\.)\S+/i;

export const assistantRequestSchema = z.object({
  workId: z.uuid(),
  description: z.string().trim().min(20).max(1200),
  consent: z.literal(true),
}).strict().superRefine((input, context) => {
  if (injectionPatterns.some((pattern) => pattern.test(input.description))) {
    context.addIssue({ code: "custom", path: ["description"], message: "Remova instruções direcionadas ao assistente." });
  }
  if (
    bankFieldPattern.test(input.description)
    || labeledBankValuePattern.test(input.description)
    || cpfPattern.test(input.description)
    || longIdentifierPattern.test(input.description)
    || emailPattern.test(input.description)
    || linkPattern.test(input.description)
  ) {
    context.addIssue({ code: "custom", path: ["description"], message: "Remova dados pessoais ou bancários antes de enviar." });
  }
});

const suggestionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.enum(["material", "labor", "service", "transport", "equipment", "other"]),
  stage: z.string().trim().min(1).max(80),
  unit: z.enum(["un", "m", "m2", "m3", "kg", "l", "h", "diaria", "pacote", "nao_informado"]),
  rationale: z.string().trim().min(1).max(300),
}).strict();

export const assistantDraftSchema = z.object({
  summary: z.string().trim().min(1).max(500),
  assumptions: z.array(z.string().trim().min(1).max(180)).max(8),
  suggestions: z.array(suggestionSchema).min(1).max(12),
}).strict();

export type AssistantRequest = z.infer<typeof assistantRequestSchema>;
export type AssistantDraft = z.infer<typeof assistantDraftSchema>;

export const assistantDraftJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "assumptions", "suggestions"],
  properties: {
    summary: { type: "string" },
    assumptions: { type: "array", items: { type: "string" } },
    suggestions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "category", "stage", "unit", "rationale"],
        properties: {
          name: { type: "string" },
          category: { type: "string", enum: ["material", "labor", "service", "transport", "equipment", "other"] },
          stage: { type: "string" },
          unit: { type: "string", enum: ["un", "m", "m2", "m3", "kg", "l", "h", "diaria", "pacote", "nao_informado"] },
          rationale: { type: "string" },
        },
      },
    },
  },
} as const;

export const receiptItemExtractionSchema = z.object({
  description: z.string().trim().min(1).max(200),
  quantity: z.number().positive().max(100_000),
  unit: z.string().trim().min(1).max(20).default("un"),
  unitPriceCents: z.number().int().nonnegative(),
  totalCents: z.number().int().positive(),
  suggestedScopeItemId: z.string().uuid().optional(),
});

export const receiptExtractionOutputSchema = z.object({
  counterpartyName: z.string().trim().min(1).max(150).nullable(),
  counterpartyDocument: z.string().trim().max(20).nullable().optional(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  totalCents: z.number().int().positive(),
  items: z.array(receiptItemExtractionSchema).min(1).max(50),
  notes: z.string().max(500).default(""),
});

export type ReceiptExtractionOutput = z.infer<typeof receiptExtractionOutputSchema>;

export const receiptExtractionJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "counterpartyName",
    "counterpartyDocument",
    "issueDate",
    "totalCents",
    "items",
    "notes",
  ],
  properties: {
    counterpartyName: {
      type: ["string", "null"],
      description: "Nome ou razão social do estabelecimento emissor, ou null",
    },
    counterpartyDocument: {
      type: ["string", "null"],
      description: "CNPJ ou CPF do estabelecimento emissor se visível, ou null",
    },
    issueDate: {
      type: ["string", "null"],
      description: "Data de emissão no formato YYYY-MM-DD, ou null",
    },
    totalCents: {
      type: "integer",
      description: "Valor total líquido da nota ou cupom fiscal em centavos inteiros",
    },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "description",
          "quantity",
          "unit",
          "unitPriceCents",
          "totalCents",
        ],
        properties: {
          description: {
            type: "string",
            description: "Descrição do produto ou material comprado",
          },
          quantity: {
            type: "number",
            description: "Quantidade do item",
          },
          unit: {
            type: "string",
            description: "Unidade de medida (un, kg, m, m2, m3, sc, etc.)",
          },
          unitPriceCents: {
            type: "integer",
            description: "Preço unitário em centavos inteiros",
          },
          totalCents: {
            type: "integer",
            description: "Valor total do item em centavos inteiros",
          },
        },
      },
    },
    notes: {
      type: "string",
      description: "Número do cupom fiscal, série ou observações relevantes",
    },
  },
} as const;

