import { describe, expect, it } from "vitest";
import { diaryEntryInputSchema } from "@/modules/diary/schema";
const ok = { workId: "11111111-1111-4111-8111-111111111111", entryOn: "2026-10-01", weather: null, workers: null, note: "Concretagem da laje", progressPct: null };
describe("diaryEntryInputSchema", () => {
  it("aceita o mínimo", () => expect(diaryEntryInputSchema.safeParse(ok).success).toBe(true));
  it("recusa futuro, texto vazio e percentual > 100", () => {
    expect(diaryEntryInputSchema.safeParse({ ...ok, entryOn: "2999-01-01" }).success).toBe(false);
    expect(diaryEntryInputSchema.safeParse({ ...ok, note: "   " }).success).toBe(false);
    expect(diaryEntryInputSchema.safeParse({ ...ok, progressPct: 101 }).success).toBe(false);
  });
  it("recusa clima fora da lista, pessoas negativas/fracionadas e texto longo", () => {
    expect(diaryEntryInputSchema.safeParse({ ...ok, weather: "neve" }).success).toBe(false);
    expect(diaryEntryInputSchema.safeParse({ ...ok, workers: -1 }).success).toBe(false);
    expect(diaryEntryInputSchema.safeParse({ ...ok, workers: 1.5 }).success).toBe(false);
    expect(diaryEntryInputSchema.safeParse({ ...ok, note: "a".repeat(2001) }).success).toBe(false);
    expect(diaryEntryInputSchema.safeParse({ ...ok, entryOn: "2026-02-31" }).success).toBe(false);
  });
});
