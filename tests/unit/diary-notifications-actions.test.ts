import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  archived: false,
  session: vi.fn(),
  access: vi.fn(),
  saveDiaryEntry: vi.fn(),
  deleteDiaryEntry: vi.fn(),
  attachWorkFile: vi.fn(),
  saveSubscription: vi.fn(),
  removeSubscription: vi.fn(),
  savePrefs: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ getSession: mocks.session }));
vi.mock("@/modules/sharing/access", async (importOriginal) => ({ ...(await importOriginal<object>()), getWorkAccess: mocks.access }));
vi.mock("@/modules/works/archived", () => ({ ARCHIVED_WORK_ERROR: "arquivada", isArchivedWork: async () => mocks.archived }));
vi.mock("@/modules/diary/service", () => ({ saveDiaryEntry: mocks.saveDiaryEntry, deleteDiaryEntry: mocks.deleteDiaryEntry }));
vi.mock("@/modules/documents/work-files", () => ({ attachWorkFile: mocks.attachWorkFile }));
vi.mock("@/modules/notifications/service", () => ({
  saveSubscription: mocks.saveSubscription, removeSubscription: mocks.removeSubscription, savePrefs: mocks.savePrefs,
}));

import { deleteDiaryEntryAction, saveDiaryEntryAction } from "@/modules/diary/actions";
import { savePrefsAction, subscribeAction, unsubscribeAction } from "@/modules/notifications/actions";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";

const WORK = "11111111-1111-4111-8111-111111111111";
const ENTRY = "22222222-2222-4222-8222-222222222222";
const photo = (name = "a.png", type = "image/png", bytes = 4) => new File([new Uint8Array(bytes)], name, { type });

function diaryForm(files: File[] = []) {
  const data = new FormData();
  data.set("workId", WORK);
  data.set("entryOn", "2026-10-12");
  data.set("note", "Concretagem da laje");
  data.set("workers", "5");
  data.set("progressPct", "");
  for (const file of files) data.append("photo", file);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.archived = false;
  mocks.session.mockResolvedValue({ db: { tag: "db" }, userId: "user" });
  mocks.access.mockResolvedValue({ role: "owner", ownerId: "owner" });
  mocks.saveDiaryEntry.mockResolvedValue({ ok: true, data: { id: ENTRY } });
  mocks.attachWorkFile.mockResolvedValue({ ok: true, data: { id: "file" } });
});

describe("saveDiaryEntryAction", () => {
  it("saves under the work owner and turns empty optional numbers into null", async () => {
    expect(await saveDiaryEntryAction({}, diaryForm())).toEqual({ success: "Registro salvo", id: ENTRY });
    expect(mocks.saveDiaryEntry).toHaveBeenCalledWith({ tag: "db" }, "owner", expect.objectContaining({ workId: WORK, workers: 5, progressPct: null, weather: null }));
    expect(mocks.attachWorkFile).not.toHaveBeenCalled();
  });

  it("lets a launcher write but not a viewer", async () => {
    mocks.access.mockResolvedValue({ role: "launcher", ownerId: "owner" });
    expect((await saveDiaryEntryAction({}, diaryForm())).success).toBe("Registro salvo");
    mocks.access.mockResolvedValue({ role: "viewer", ownerId: "owner" });
    expect(await saveDiaryEntryAction({}, diaryForm())).toEqual({ error: READ_ONLY_ERROR });
  });

  it.each([
    ["more than six photos", Array.from({ length: 7 }, () => photo()), "Escolha no máximo 6 fotos."],
    ["a type that is not an image", [photo("a.gif", "image/gif")], "Fotos só em JPEG, PNG ou WebP."],
    ["photos that together pass 15 MiB", [photo("a.png", "image/png", 9 * 1024 * 1024), photo("b.png", "image/png", 9 * 1024 * 1024)], "As fotos juntas passam de 15 MiB. Escolha menos fotos."],
  ])("rejects %s before saving anything", async (_name, files, error) => {
    expect(await saveDiaryEntryAction({}, diaryForm(files))).toEqual({ error });
    expect(mocks.saveDiaryEntry).not.toHaveBeenCalled();
  });

  it("attaches each photo to the new entry", async () => {
    await saveDiaryEntryAction({}, diaryForm([photo("a.png"), photo("b.jpg", "image/jpeg")]));
    expect(mocks.attachWorkFile).toHaveBeenCalledTimes(2);
    expect(mocks.attachWorkFile.mock.calls[0][3]).toEqual({ kind: "diary", refId: ENTRY, title: "Foto do diário" });
    expect(mocks.attachWorkFile.mock.calls[1][4]).toMatchObject({ mimeType: "image/jpeg" });
  });

  it("reports the entry as created when a photo fails to upload", async () => {
    mocks.attachWorkFile.mockResolvedValue({ ok: false, error: "boom" });
    expect(await saveDiaryEntryAction({}, diaryForm([photo()]))).toEqual({ error: "Entrada já criada, mas a foto 1 não subiu: boom", id: ENTRY });
  });

  it("reuses existing entry id on photo upload retry without duplicating the entry", async () => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: async () => ({ data: { id: ENTRY }, error: null }),
    };
    mocks.session.mockResolvedValueOnce({ db: { tag: "db", from: () => chain }, userId: "user" });
    const data = diaryForm([photo()]);
    data.set("id", ENTRY);
    expect(await saveDiaryEntryAction({}, data)).toEqual({ success: "Registro salvo", id: ENTRY });
    expect(mocks.saveDiaryEntry).not.toHaveBeenCalled();
    expect(mocks.attachWorkFile).toHaveBeenCalledWith(expect.anything(), "owner", WORK, { kind: "diary", refId: ENTRY, title: "Foto do diário" }, expect.anything(), expect.stringMatching(/^[0-9a-f-]{36}$/));
  });

  it("keeps the entry on retry when the lookup fails, instead of creating another", async () => {
    const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: null, error: { message: "boom" } }) };
    mocks.session.mockResolvedValueOnce({ db: { tag: "db", from: () => chain }, userId: "user" });
    const data = diaryForm([photo()]);
    data.set("id", ENTRY);
    expect(await saveDiaryEntryAction({}, data)).toEqual({ error: "Não foi possível salvar. Tente de novo.", id: ENTRY });
    expect(mocks.saveDiaryEntry).not.toHaveBeenCalled();
  });

  it("gives the same photo the same id on every send, so a retry never repeats it", async () => {
    await saveDiaryEntryAction({}, diaryForm([photo("a.png")]));
    await saveDiaryEntryAction({}, diaryForm([photo("a.png")]));
    const [first, second] = mocks.attachWorkFile.mock.calls.map((call) => call[5]);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
  });

  it("refuses saving on an archived work", async () => {
    mocks.archived = true;
    expect(await saveDiaryEntryAction({}, diaryForm())).toEqual({ error: "arquivada" });
    expect(mocks.saveDiaryEntry).not.toHaveBeenCalled();
  });
});

describe("deleteDiaryEntryAction", () => {
  const form = (workId = WORK, id = ENTRY) => {
    const data = new FormData();
    data.set("workId", workId);
    data.set("id", id);
    return data;
  };
  it("refuses malformed ids before reading the access", async () => {
    expect(await deleteDiaryEntryAction({}, form("x", ENTRY))).toEqual({ error: "Registro não encontrado" });
    expect(mocks.access).not.toHaveBeenCalled();
  });
  it("is owner-only", async () => {
    mocks.access.mockResolvedValue({ role: "launcher", ownerId: "owner" });
    expect(await deleteDiaryEntryAction({}, form())).toEqual({ error: READ_ONLY_ERROR });
    expect(mocks.deleteDiaryEntry).not.toHaveBeenCalled();
  });
  it("deletes for the owner", async () => {
    mocks.deleteDiaryEntry.mockResolvedValue({ ok: true });
    expect(await deleteDiaryEntryAction({}, form())).toEqual({ success: "Registro excluído" });
    expect(mocks.deleteDiaryEntry).toHaveBeenCalledWith({ tag: "db" }, WORK, ENTRY);
  });
  it("refuses deleting on an archived work", async () => {
    mocks.archived = true;
    expect(await deleteDiaryEntryAction({}, form())).toEqual({ error: "arquivada" });
    expect(mocks.deleteDiaryEntry).not.toHaveBeenCalled();
  });
});

describe("notification actions", () => {
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  };

  it("subscribe refuses a payload that is not JSON", async () => {
    expect(await subscribeAction({}, form({ subscription: "{nope" }))).toEqual({ error: "Aparelho não suportado para avisos." });
    expect(mocks.saveSubscription).not.toHaveBeenCalled();
  });
  it("subscribe hands the parsed subscription to the service", async () => {
    mocks.saveSubscription.mockResolvedValue({ ok: true });
    const subscription = { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "a", auth: "b" } };
    expect(await subscribeAction({}, form({ subscription: JSON.stringify(subscription) }))).toEqual({ success: "Avisos ativados neste aparelho" });
    expect(mocks.saveSubscription).toHaveBeenCalledWith({ tag: "db" }, "user", subscription);
  });
  it("subscribe returns the service error", async () => {
    mocks.saveSubscription.mockResolvedValue({ ok: false, error: "Endpoint inválido" });
    expect(await subscribeAction({}, form({ subscription: "{}" }))).toEqual({ error: "Endpoint inválido" });
  });
  it("unsubscribe passes only the endpoint", async () => {
    mocks.removeSubscription.mockResolvedValue({ ok: true });
    expect(await unsubscribeAction({}, form({ endpoint: "https://fcm.googleapis.com/x" }))).toEqual({ success: "Avisos desativados neste aparelho" });
    expect(mocks.removeSubscription).toHaveBeenCalledWith({ tag: "db" }, "https://fcm.googleapis.com/x");
  });
  it("savePrefs reads the checkbox and the number of days", async () => {
    mocks.savePrefs.mockResolvedValue({ ok: true });
    await savePrefsAction({}, form({ enabled: "on", daysBefore: "3" }));
    expect(mocks.savePrefs).toHaveBeenLastCalledWith({ tag: "db" }, "user", { enabled: true, daysBefore: 3 });
    await savePrefsAction({}, form({ daysBefore: "0" }));
    expect(mocks.savePrefs).toHaveBeenLastCalledWith({ tag: "db" }, "user", { enabled: false, daysBefore: 0 });
  });
});
