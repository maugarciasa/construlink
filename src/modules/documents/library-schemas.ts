import { z } from "zod";

export const libraryCategories = ["project", "contract", "invoice", "receipt", "photo", "warranty", "other"] as const;
export type LibraryCategory = (typeof libraryCategories)[number];

const uuidSchema = z.uuid();
const nullableText = (max: number) => z.string().trim().max(max).optional().transform((value) => value || null);
const nullableDate = z.union([z.literal(""), z.iso.date()]).optional().transform((value) => value || null);
const nullableUuid = z.union([z.literal(""), uuidSchema]).optional().transform((value) => value || null);
const tagList = z.string().max(500).optional().transform((value) => {
  const seen = new Set<string>();
  return (value ?? "").split(/[\n,;]/).map((tag) => tag.trim().toLocaleLowerCase("pt-BR"))
    .filter((tag) => tag && !seen.has(tag) && Boolean(seen.add(tag)));
});

const itemMetadata = z.object({
  workId: uuidSchema,
  title: z.string().trim().min(1).max(160),
  category: z.enum(libraryCategories),
  description: nullableText(1000),
  warrantyProvider: nullableText(160),
  warrantyReference: nullableText(120),
  warrantyStartsOn: nullableDate,
  warrantyExpiresOn: nullableDate,
  stageId: nullableUuid,
  environmentId: nullableUuid,
  counterpartyId: nullableUuid,
  tags: tagList,
  effectiveOn: nullableDate,
  expiresOn: nullableDate,
}).strict();

function validateWarrantyMetadata(
  value: z.output<typeof itemMetadata>,
  context: z.RefinementCtx,
) {
  const warrantyFields = [
    value.warrantyProvider,
    value.warrantyReference,
    value.warrantyStartsOn,
    value.warrantyExpiresOn,
  ];
  if (value.category !== "warranty" && warrantyFields.some(Boolean)) {
    context.addIssue({ code: "custom", path: ["category"], message: "Dados de garantia exigem a categoria garantia." });
  }
  if (
    value.warrantyStartsOn
    && value.warrantyExpiresOn
    && value.warrantyExpiresOn < value.warrantyStartsOn
  ) {
    context.addIssue({ code: "custom", path: ["warrantyExpiresOn"], message: "O fim da garantia deve ser posterior ao início." });
  }
  if (
    value.effectiveOn
    && value.expiresOn
    && value.expiresOn < value.effectiveOn
  ) {
    context.addIssue({ code: "custom", path: ["expiresOn"], message: "A data de vencimento deve ser posterior à vigência." });
  }
  if (value.tags.length > 10 || value.tags.some((tag) => tag.length > 32)) {
    context.addIssue({ code: "custom", path: ["tags"], message: "Use até 10 etiquetas, com no máximo 32 caracteres cada." });
  }
}

export const libraryItemMetadataSchema = itemMetadata.superRefine(validateWarrantyMetadata);

export const libraryVersionSchema = z.object({
  workId: uuidSchema,
  versionNote: nullableText(500),
}).strict();

export const newLibraryItemSchema = itemMetadata.extend({
  versionNote: nullableText(500),
}).strict().superRefine(validateWarrantyMetadata);

export const updateLibraryItemSchema = itemMetadata.extend({
  itemId: uuidSchema,
}).strict().superRefine(validateWarrantyMetadata);

export const appendLibraryVersionSchema = libraryVersionSchema.extend({
  itemId: uuidSchema,
}).strict();

export const libraryNoticeWindowSchema = z.object({
  workId: uuidSchema,
  noticeWindowDays: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(365)),
}).strict();

export const documentLibrarySettingsSnapshotSchema = z.object({
  warrantyNoticeWindowDays: z.number().int().min(0).max(365),
  asOfDate: z.iso.date(),
}).strict();

const snapshotVersionSchema = z.object({
  id: uuidSchema,
  documentId: uuidSchema,
  versionNumber: z.number().int().positive(),
  versionNote: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  filename: z.string().min(1).max(255),
  mimeType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"]),
  sizeBytes: z.number().int().positive().max(15 * 1024 * 1024),
  documentCreatedAt: z.iso.datetime({ offset: true }),
}).strict();

export const documentLibrarySnapshotSchema = z.array(z.object({
  id: uuidSchema,
  title: z.string().min(1).max(160),
  category: z.enum(libraryCategories),
  description: z.string().nullable(),
  warrantyProvider: z.string().nullable(),
  warrantyReference: z.string().nullable(),
  warrantyStartsOn: z.iso.date().nullable(),
  warrantyExpiresOn: z.iso.date().nullable(),
  stageId: uuidSchema.nullable(),
  stageName: z.string().nullable(),
  environmentId: uuidSchema.nullable(),
  environmentName: z.string().nullable(),
  counterpartyId: uuidSchema.nullable(),
  counterpartyName: z.string().nullable(),
  tags: z.array(z.string().min(1).max(32)).max(10),
  effectiveOn: z.iso.date().nullable(),
  expiresOn: z.iso.date().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
  versions: z.array(snapshotVersionSchema),
}).strict());

export type LibraryItemMetadata = z.output<typeof libraryItemMetadataSchema>;
export type DocumentLibraryItemSnapshot = z.output<typeof documentLibrarySnapshotSchema>[number];
