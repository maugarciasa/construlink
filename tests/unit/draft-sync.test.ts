import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const h = vi.hoisted(() => ({ effects: [] as (() => unknown)[], save: vi.fn(), failed: vi.fn(), remove: vi.fn(), list: vi.fn() }));
vi.mock("react", async () => ({
  ...(await vi.importActual<typeof import("react")>("react")),
  useState: (initial: unknown) => [initial, vi.fn()],
  useRef: (initial: unknown) => ({ current: initial }),
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => unknown) => { h.effects.push(fn); },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/ui", () => ({ Button: () => null, ConfirmDialog: () => null }));
vi.mock("@/modules/expenses/draft-user", () => ({ useDraftUser: () => "u1" }));
vi.mock("@/modules/expenses/actions", () => ({ saveExpenseAction: h.save }));
vi.mock("@/modules/expenses/offline-queue", () => ({
  DRAFTS_CHANGED: "drafts", listDrafts: h.list, markDraftFailed: h.failed, removeDraft: h.remove, resetDraftAttempts: vi.fn(),
}));
import { DraftSync } from "@/modules/expenses/draft-sync";

const draft = (id: string, createdAt: number) => ({ id, userId: "u1", createdAt, workId: "w", categoryId: "c", occurredOn: "2026-10-01", amount: "1,00", description: "d", counterparty: "", notes: "", paid: "1", dueOn: "", installments: "1" });

beforeEach(() => { h.effects.length = 0; h.save.mockReset(); h.failed.mockReset(); h.remove.mockReset(); h.list.mockReset(); });
afterEach(() => vi.unstubAllGlobals());

describe("DraftSync", () => {
  it("exceção não-rede marca o rascunho como falho e segue a fila", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn(), setTimeout: vi.fn(), clearTimeout: vi.fn() });
    vi.stubGlobal("document", { addEventListener: vi.fn(), removeEventListener: vi.fn(), visibilityState: "visible" });
    const a = draft("a", 1), b = draft("b", 2);
    h.list.mockResolvedValue([a, b]);
    h.save.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce({});
    DraftSync();
    h.effects[0]();
    await vi.waitFor(() => expect(h.remove).toHaveBeenCalledWith("b"));
    expect(h.failed).toHaveBeenCalledWith(a, "Não foi possível enviar. Tente de novo.");
  });

  it("faixa de status usa empty:sr-only, não empty:hidden", () => {
    const src = readFileSync("src/modules/expenses/draft-sync.tsx", "utf8");
    expect(src).toContain("empty:sr-only");
    expect(src).not.toContain("empty:hidden");
  });
});
