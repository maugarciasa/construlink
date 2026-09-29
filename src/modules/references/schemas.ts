import { z } from "zod";
import { MAX_REFERENCE_ROWS } from "./csv";

const MAX_INT64 = BigInt("9223372036854775807");
const brazilianStates = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS",
  "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC",
  "SP", "SE", "TO",
]);

const safeText = (minimum: number, maximum: number) => z.string()
  .trim()
  .min(minimum)
  .max(maximum)
  .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), "Use texto sem caracteres de controle.");

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Competência deve usar AAAA-MM.");
const regionSchema = z.string().length(2).transform((value) => value.toUpperCase())
  .refine((value) => brazilianStates.has(value), "Selecione uma unidade federativa brasileira.");

export const referenceImportMetadataSchema = z.object({
  workId: z.uuid(),
  datasetId: z.union([z.literal(""), z.uuid()]).transform((value) => value || null),
  kind: z.enum(["sinapi", "cub"]),
  datasetName: safeText(1, 120),
  versionLabel: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/, "Versão deve usar letras, números, ponto, hífen ou sublinhado."),
  sourceTitle: safeText(1, 180),
  sourcePublisher: safeText(1, 120),
  licenseEvidence: safeText(1, 300),
  sourceUrl: z.union([z.literal(""), z.url()]).transform((value) => value || null)
    .refine((value) => value === null || new URL(value).protocol === "https:", "A fonte deve usar HTTPS."),
  competence: monthSchema,
  regionCode: regionSchema,
  desonerated: z.enum(["true", "false"]).transform((value) => value === "true"),
  filename: z.string().min(5).max(255)
    .refine((value) => !/[\\/\u0000-\u001f]/.test(value), "Nome de arquivo inválido.")
    .refine((value) => /\.(csv|xlsx)$/i.test(value), "Envie um arquivo CSV ou XLSX."),
  sha256Hex: z.string().regex(/^[0-9a-f]{64}$/i, "Hash do arquivo inválido.").transform((value) => value.toLowerCase()),
}).strict();

export const referenceImportItemSchema = z.object({
  code: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/),
  description: safeText(1, 500).refine((value) => !/^[\s\u0000-\u001f]*[=+@-]/.test(value), "Descrição com prefixo executável rejeitada."),
  unit: z.string().regex(/^[\p{L}\p{N}²³./%_-]{1,24}$/u),
  unitPriceCents: z.string().regex(/^[1-9]\d{0,18}$/).refine(
    (value) => BigInt(value) <= MAX_INT64,
    "Preço excede o limite suportado.",
  ),
}).strict();

export const referenceImportItemsSchema = z.array(referenceImportItemSchema)
  .min(1, "O arquivo precisa conter pelo menos um item.")
  .max(MAX_REFERENCE_ROWS, "O arquivo aceita até 10.000 itens.")
  .superRefine((items, context) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      const key = item.code.toLocaleUpperCase("pt-BR");
      if (seen.has(key)) {
        context.addIssue({
          code: "custom",
          path: [index, "code"],
          message: "Código repetido nesta versão.",
        });
      }
      seen.add(key);
    });
  });

export type ReferenceImportMetadata = z.infer<typeof referenceImportMetadataSchema>;
export type ReferenceImportItem = z.infer<typeof referenceImportItemSchema>;
