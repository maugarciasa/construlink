import { z } from "zod";
import { initialEnvironmentNames, initialFeatures, type WorkFeature } from "./defaults";

const dimension = z.coerce.number().positive().max(1000);

export const createWorkSchema = z.object({
  workId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  buildingType: z.string().trim().min(1).max(80),
  lotWidthM: dimension,
  lotLengthM: dimension,
  environmentNames: z.array(z.string().trim().min(1).max(100)).max(40).superRefine((names, context) => {
    if (new Set(names).size !== names.length) {
      context.addIssue({ code: "custom", message: "Os ambientes não podem se repetir." });
    }
  }),
  features: z.record(z.string(), z.boolean()),
});

export const updateWorkSchema = createWorkSchema.extend({
  workId: z.string().uuid(),
  expectedVersion: z.coerce.number().int().positive(),
});

export const addClassificationSchema = z.object({
  workId: z.string().uuid(),
  kind: z.enum(["stage", "category", "environment"]),
  name: z.string().trim().min(1).max(120),
  domain: z.enum(["construction", "land", "documentation", "financing", "other"]).optional(),
});

export const updateClassificationSchema = addClassificationSchema.extend({
  id: z.string().uuid(),
  status: z.enum(["planned", "in_progress", "completed", "paused"]).optional(),
  plannedStartOn: z.string().date().or(z.literal("")).optional(),
  plannedEndOn: z.string().date().or(z.literal("")).optional(),
}).superRefine((value, context) => {
  if (value.kind === "stage" && !value.status) {
    context.addIssue({ code: "custom", path: ["status"], message: "Informe o status atual da etapa." });
  }
  if (value.kind === "category" && !value.domain) {
    context.addIssue({ code: "custom", path: ["domain"], message: "Informe o grupo da categoria." });
  }
});

export const archiveClassificationSchema = z.object({
  workId: z.string().uuid(),
  kind: z.enum(["stage", "category", "environment"]),
  id: z.string().uuid(),
});

export function featureValues(input: Record<string, boolean>): Record<WorkFeature, boolean> {
  return Object.fromEntries(
    Object.keys(initialFeatures).map((feature) => [feature, input[feature] === true]),
  ) as Record<WorkFeature, boolean>;
}

export function environmentNameDefaults() {
  return [...initialEnvironmentNames];
}
