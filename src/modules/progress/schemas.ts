import { z } from "zod";

const uuid = z.string().uuid();
const dateInput = z.string().date().or(z.literal(""));
const percentageInput = z.preprocess(
  (value) => typeof value === "number" ? String(value) : value,
  z.string()
    .regex(/^(?:100(?:\.0{1,2})?|(?:\d|[1-9]\d)(?:\.\d{1,2})?)$/, "Use percentual entre 0 e 100.")
    .transform(Number),
);

export const stageProgressSchema = z.object({
  workId: uuid,
  stageId: uuid,
  expectedRevision: z.coerce.number().int().min(0).max(2_147_483_646),
  percentage: percentageInput,
  note: z.string().trim().max(1000).optional().default(""),
  progressOn: dateInput.optional().default(""),
});

export const stageScheduleSchema = z.object({
  workId: uuid,
  stageId: uuid,
  expectedVersion: z.coerce.number().int().min(1).max(2_147_483_646),
  plannedStartOn: dateInput.optional().default(""),
  plannedEndOn: dateInput.optional().default(""),
  actualStartOn: dateInput.optional().default(""),
  actualEndOn: dateInput.optional().default(""),
}).superRefine((value, context) => {
  if (value.plannedStartOn && value.plannedEndOn && value.plannedEndOn < value.plannedStartOn) {
    context.addIssue({ code: "custom", path: ["plannedEndOn"], message: "O fim previsto deve ser igual ou posterior ao início." });
  }
  if (value.actualStartOn && value.actualEndOn && value.actualEndOn < value.actualStartOn) {
    context.addIssue({ code: "custom", path: ["actualEndOn"], message: "O fim real deve ser igual ou posterior ao início." });
  }
  if (value.actualEndOn && !value.actualStartOn) {
    context.addIssue({ code: "custom", path: ["actualStartOn"], message: "Informe o início real antes do fim real." });
  }
});

export const constructionJournalSchema = z.object({
  workId: uuid,
  stageId: uuid.or(z.literal("")),
  entryType: z.enum(["diary", "occurrence"]),
  occurredOn: dateInput.optional().default(""),
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(4000),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  weather: z.string().trim().max(120).optional().default(""),
  fieldConditions: z.string().trim().max(2000).optional().default(""),
}).superRefine((value, context) => {
  if (value.entryType === "diary" && value.priority !== "normal") {
    context.addIssue({ code: "custom", path: ["priority"], message: "Diário não usa prioridade de ocorrência." });
  }
});

export const resolveOccurrenceSchema = z.object({
  workId: uuid,
  entryId: uuid,
  note: z.string().trim().min(1).max(2000),
});

export const constructionPhotoSchema = z.object({
  workId: uuid,
  documentId: uuid,
  stageId: uuid.or(z.literal("")),
  journalEntryId: uuid.or(z.literal("")),
  capturedAt: z.string().datetime({ offset: true }).or(z.literal("")).optional().default(""),
  description: z.string().trim().max(1000).optional().default(""),
});

export const constructionPhotoUploadSchema = constructionPhotoSchema.omit({ documentId: true }).extend({
  filename: z.string().min(1).max(1024),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});
