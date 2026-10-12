import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DRAFT_FIELDS, type DraftFields } from "@/modules/expenses/offline-draft";
import { clearDrafts, DRAFTS_CHANGED, enqueueDraft, listDrafts, markDraftFailed, removeDraft, resetDraftAttempts } from "@/modules/expenses/offline-queue";

// A fila usa window.dispatchEvent para avisar a tela; no Node basta um EventTarget.
const events = new EventTarget();
vi.stubGlobal("window", { dispatchEvent: (event: Event) => events.dispatchEvent(event) });

const fields = (workId: string, description = "Cimento"): DraftFields =>
  Object.fromEntries(DRAFT_FIELDS.map((field) => [field, field === "workId" ? workId : field === "description" ? description : "x"])) as DraftFields;

/** createdAt vem do relógio: sem fixar o Date, dois rascunhos no mesmo milissegundo saem em ordem aleatória (desempate por id). */
async function enqueueAt(ms: number, userId: string, draft: DraftFields) {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(ms);
    await enqueueDraft(userId, draft);
  } finally {
    vi.useRealTimers();
  }
}

describe("offline draft queue", () => {
  beforeEach(async () => {
    await clearDrafts("ana");
    await clearDrafts("beto");
  });

  it("keeps each user's drafts apart on a shared device", async () => {
    await enqueueDraft("ana", fields("w1"));
    await enqueueDraft("beto", fields("w1", "Areia"));
    expect((await listDrafts("ana")).map((d) => d.description)).toEqual(["Cimento"]);
    expect((await listDrafts("beto")).map((d) => d.description)).toEqual(["Areia"]);
  });

  it("filters by work and lists oldest first", async () => {
    await enqueueAt(1_000, "ana", fields("w1", "primeiro"));
    await enqueueAt(2_000, "ana", fields("w2", "outra obra"));
    await enqueueAt(3_000, "ana", fields("w1", "segundo"));
    expect((await listDrafts("ana", "w1")).map((d) => d.description)).toEqual(["primeiro", "segundo"]);
    expect(await listDrafts("ana", "w3")).toEqual([]);
  });

  it("counts a failed attempt and clears the count on a manual retry", async () => {
    await enqueueDraft("ana", fields("w1"));
    const [draft] = await listDrafts("ana");
    await markDraftFailed(draft, "falhou");
    const [failed] = await listDrafts("ana");
    expect(failed).toMatchObject({ lastError: "falhou", attempts: 1 });
    await markDraftFailed(failed, "falhou de novo");
    expect((await listDrafts("ana"))[0].attempts).toBe(2);
    await resetDraftAttempts((await listDrafts("ana"))[0]);
    expect((await listDrafts("ana"))[0]).toMatchObject({ attempts: 0, lastError: undefined });
  });

  it("removes one draft and clears only the logged-out user's drafts", async () => {
    await enqueueAt(1_000, "ana", fields("w1", "a"));
    await enqueueAt(2_000, "ana", fields("w1", "b"));
    await enqueueAt(3_000, "beto", fields("w1", "c"));
    await removeDraft((await listDrafts("ana"))[0].id);
    expect((await listDrafts("ana")).map((d) => d.description)).toEqual(["b"]);
    await clearDrafts("ana");
    expect(await listDrafts("ana")).toEqual([]);
    expect(await listDrafts("beto")).toHaveLength(1);
  });

  it("tells the screen when the queue changes", async () => {
    const changed = vi.fn();
    events.addEventListener(DRAFTS_CHANGED, changed);
    await enqueueDraft("ana", fields("w1"));
    await clearDrafts("ana");
    events.removeEventListener(DRAFTS_CHANGED, changed);
    expect(changed).toHaveBeenCalledTimes(2);
  });
});
