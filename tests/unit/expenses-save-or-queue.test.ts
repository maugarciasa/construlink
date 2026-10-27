import { afterEach, describe, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/modules/expenses/actions", () => ({ saveExpenseAction: save }));
vi.mock("@/modules/expenses/offline-queue", () => ({ enqueueDraft: vi.fn() }));

import { saveOrQueue } from "@/modules/expenses/expense-save";

afterEach(() => {
  vi.unstubAllGlobals();
  save.mockReset();
});

describe("saveOrQueue", () => {
  it("erro que não é de rede devolve {error} em vez de lançar", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    save.mockRejectedValue(new Error("boom"));
    await expect(saveOrQueue("u", {}, new FormData())).resolves.toEqual({ error: "Não foi possível salvar. Tente de novo." });
  });
});
