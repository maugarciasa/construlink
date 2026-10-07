import { z } from "zod";
import { quantitySchema } from "@/modules/finance/schemas";

const uuidSchema = z.string().uuid();
const unitPriceSchema = z.string()
  .regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/, "Preço unitário deve ser decimal com até seis casas.");

export const budgetLineInputSchema = z.object({
  workId: uuidSchema,
  draftId: uuidSchema,
  expectedVersion: z.coerce.number().int().positive(),
  lineId: uuidSchema.nullable(),
  scopeItemId: uuidSchema.nullable(),
  name: z.string().trim().min(1).max(160),
  itemType: z.enum(["material", "labor", "service", "land", "documentation", "financing", "other"]),
  costDomain: z.enum(["construction", "land", "documentation", "financing", "other"]),
  categoryId: uuidSchema,
  stageId: uuidSchema.nullable(),
  environmentId: uuidSchema.nullable(),
  unit: z.string().trim().min(1).max(32),
  quantity: quantitySchema,
  unitPrice: unitPriceSchema,
  notes: z.string().trim().max(1000).nullable(),
}).strict();

export const budgetLineResultSchema = z.object({
  line_id: uuidSchema,
  scope_item_id: uuidSchema,
  quantity: quantitySchema,
  unit_price: unitPriceSchema,
  line_total_cents: z.string().regex(/^(?:0|[1-9]\d*)$/),
  version: z.number().int().positive(),
}).strict();

export const budgetLineSnapshotSchema = z.object({
  line_id: uuidSchema,
  scope_item_id: uuidSchema,
  name: z.string(),
  item_type: z.string(),
  cost_domain: z.string(),
  category_id: uuidSchema,
  category_name: z.string(),
  stage_id: uuidSchema.nullable(),
  stage_name: z.string().nullable(),
  environment_id: uuidSchema.nullable(),
  environment_name: z.string().nullable(),
  quantity: quantitySchema,
  unit: z.string(),
  unit_price: unitPriceSchema,
  line_total_cents: z.string().regex(/^(?:0|[1-9]\d*)$/),
  notes: z.string().nullable(),
  reference: z.object({
    item_id: uuidSchema,
    dataset_id: uuidSchema,
    version_id: uuidSchema,
    worksheet: z.string(),
    code: z.string(),
    description: z.string(),
    unit: z.string(),
    unit_price_cents: z.string().regex(/^(?:0|[1-9]\d*)$/),
  }).nullable().optional(),
});

export function compareReferenceCandidate(
  line: { reference: { code: string; unit: string; unit_price_cents: string } | null },
  candidate: { code: string; unit: string; unitPriceCents: string } | null,
) {
  const source = line.reference;
  if (!source) return { status: "no-source" as const };
  if (!candidate || candidate.code.toUpperCase() !== source.code.toUpperCase()) {
    return { status: "missing-code" as const };
  }
  if (candidate.unit !== source.unit) return { status: "incompatible-unit" as const };
  return {
    status: "available" as const,
    oldPriceCents: source.unit_price_cents,
    newPriceCents: candidate.unitPriceCents,
    deltaCents: (BigInt(candidate.unitPriceCents) - BigInt(source.unit_price_cents)).toString(),
  };
}

export const budgetVersionSchema = z.object({
  id: uuidSchema,
  version_number: z.number().int().positive(),
  version: z.number().int().positive(),
  status: z.enum(["draft", "approved", "superseded"]),
  reason: z.string(),
  is_initial: z.boolean(),
  is_current: z.boolean(),
  approved_at: z.string().nullable(),
  total_cents: z.string().regex(/^(?:0|[1-9]\d*)$/),
  lines: z.array(budgetLineSnapshotSchema),
});

export const budgetSnapshotSchema = z.object({
  has_budget: z.boolean(),
  current_total_cents: z.string().regex(/^(?:0|[1-9]\d*)$/).nullable(),
  initial_total_cents: z.string().regex(/^(?:0|[1-9]\d*)$/).nullable(),
  current_version_id: uuidSchema.nullable(),
  current_version_number: z.number().int().positive().nullable(),
  initial_version_number: z.number().int().positive().nullable(),
  versions: z.array(budgetVersionSchema),
  lines: z.array(budgetLineSnapshotSchema),
});

export const forecastLineSchema = z.object({
  line_id: uuidSchema,
  scope_item_id: uuidSchema,
  remaining_cost_cents: z.string().regex(/^(?:0|[1-9]\d*)$/),
  note: z.string().nullable(),
});

export const forecastVersionSchema = z.object({
  id: uuidSchema,
  version_number: z.number().int().positive(),
  version: z.number().int().positive(),
  status: z.enum(["draft", "published", "superseded", "stale"]),
  reason: z.string(),
  as_of: z.string(),
  coverage_complete: z.boolean(),
  is_current: z.boolean(),
  is_stale: z.boolean(),
  stale_at: z.string().nullable(),
  published_at: z.string().nullable(),
  total_remaining_cost_cents: z.string().regex(/^(?:0|[1-9]\d*)$/),
  lines: z.array(forecastLineSchema),
});

export const forecastSnapshotSchema = z.object({
  has_forecast: z.boolean(),
  is_stale: z.boolean().nullable(),
  stale_at: z.string().nullable(),
  as_of: z.string().nullable(),
  coverage_complete: z.boolean(),
  missing_scope_items: z.number().int().nonnegative(),
  total_remaining_cost_cents: z.string().regex(/^(?:0|[1-9]\d*)$/).nullable(),
  lines: z.array(forecastLineSchema),
  versions: z.array(forecastVersionSchema),
});

export type BudgetLineSnapshot = z.infer<typeof budgetLineSnapshotSchema>;
export type BudgetVersion = z.infer<typeof budgetVersionSchema>;
export type BudgetSnapshot = z.infer<typeof budgetSnapshotSchema>;
export type ForecastVersion = z.infer<typeof forecastVersionSchema>;
export type ForecastSnapshot = z.infer<typeof forecastSnapshotSchema>;
export type BudgetLineInput = z.infer<typeof budgetLineInputSchema>;
