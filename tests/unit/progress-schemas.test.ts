import { describe, expect, it } from "vitest";
import { constructionJournalSchema, stageProgressSchema, stageScheduleSchema } from "../../src/modules/progress/schemas";

const workId = "21000000-0000-4000-8000-000000000001";
const stageId = "31000000-0000-4000-8000-000000000001";

describe("construction progress input schemas", () => {
  it.each(["0", "100", "25.5", "0.01"])("accepts owner-reported percentage %s", (percentage) => {
    const parsed = stageProgressSchema.safeParse({ workId, stageId, expectedRevision: "0", percentage });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.percentage).toBe(Number(percentage));
  });

  it.each(["-1", "100.01", "1.234", "101"])("rejects invalid owner-reported percentage %s", (percentage) => {
    expect(stageProgressSchema.safeParse({ workId, stageId, expectedRevision: "0", percentage }).success).toBe(false);
  });

  it("accepts its normalized percentage when an action and workflow both validate input", () => {
    const normalized = stageProgressSchema.parse({ workId, stageId, expectedRevision: "0", percentage: "25.5" });
    expect(stageProgressSchema.safeParse(normalized).success).toBe(true);
  });

  it("rejects reversed planned or actual dates", () => {
    const parsed = stageScheduleSchema.safeParse({
      workId, stageId, expectedVersion: "1",
      plannedStartOn: "2026-10-10", plannedEndOn: "2026-10-01",
    });
    expect(parsed.success).toBe(false);
  });

  it("requires actual start before an actual end date", () => {
    expect(stageScheduleSchema.safeParse({
      workId, stageId, expectedVersion: "1", actualEndOn: "2026-10-10",
    }).success).toBe(false);
  });

  it("requires diary entries to use normal priority", () => {
    expect(constructionJournalSchema.safeParse({
      workId, stageId, entryType: "diary", title: "Diário", body: "Nota", priority: "urgent",
    }).success).toBe(false);
  });
});
