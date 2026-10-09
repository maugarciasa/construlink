import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, scanReceiptImage, transcribeAudio } = vi.hoisted(() => ({ rpc: vi.fn(), scanReceiptImage: vi.fn(), transcribeAudio: vi.fn() }));
const categories = { data: [{ id: "c1", name: "Materiais" }], error: null };
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: crypto.randomUUID() } } }) },
    rpc,
    from: () => ({ select: () => ({ eq: () => ({ order: async () => categories }) }) }),
  }),
}));
vi.mock("@/modules/assistant/config", () => ({
  readScanConfig: () => ({ openai: { apiKey: "test", model: "test" }, transcribeModel: "test", maxOutputTokens: 100 }),
}));
vi.mock("@/modules/assistant/provider", () => ({ createOpenAiProvider: () => ({}), createOpenRouterProvider: () => ({}) }));
vi.mock("@/modules/assistant/audio", async (original) => ({ ...(await original<object>()), transcribeAudio }));
vi.mock("@/modules/assistant/receipt-workflow", async (original) => ({ ...(await original<object>()), scanReceiptImage }));

import { scanReceiptAction, transcribeExpenseAction } from "@/modules/assistant/actions";

const scanForm = () => {
  const data = new FormData();
  data.set("file", new File([new Uint8Array([1, 2, 3])], "nota.png", { type: "image/png" }));
  return data;
};
const audioForm = () => {
  const data = new FormData();
  data.set("file", new File([new Uint8Array([1, 2, 3])], "audio.webm", { type: "audio/webm" }));
  data.set("workId", "11111111-1111-4111-8111-111111111111");
  return data;
};

describe("paid AI calls reserve quota first", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ["limit reached", { data: false, error: null }, "Limite diário de leituras atingido. Preencha à mão ou tente amanhã."],
    ["database down", { data: null, error: { message: "down" } }, "Leitura indisponível agora. Preencha à mão."],
  ])("never calls the provider when the quota is %s", async (_case, quota, message) => {
    rpc.mockResolvedValue(quota);
    expect(await scanReceiptAction(scanForm())).toEqual({ ok: false, error: message });
    expect(await transcribeExpenseAction(audioForm())).toEqual({ ok: false, error: message });
    expect(scanReceiptImage).not.toHaveBeenCalled();
    expect(transcribeAudio).not.toHaveBeenCalled();
  });

  it("calls the provider only after the reservation succeeds", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    scanReceiptImage.mockResolvedValue({ amountCents: 100 });
    expect(await scanReceiptAction(scanForm())).toMatchObject({ ok: true });
    expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(scanReceiptImage.mock.invocationCallOrder[0]);
  });

  it("rejects a malformed work id before any database or provider call", async () => {
    const data = audioForm();
    data.set("workId", "obra");
    expect(await transcribeExpenseAction(data)).toEqual({ ok: false, error: "Grave o áudio de novo." });
    expect(rpc).not.toHaveBeenCalled();
  });
});
