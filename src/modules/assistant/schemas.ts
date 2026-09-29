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
