import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, deleteAccount } = vi.hoisted(() => ({ getUser: vi.fn(), deleteAccount: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/modules/account/service", () => ({ deleteAccount }));

import { deleteAccountAction } from "@/modules/account/actions";

const form = (password: string | null) => {
  const data = new FormData();
  if (password !== null) data.set("password", password);
  return data;
};

describe("deleteAccountAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: crypto.randomUUID(), email: "a@b.test" } } });
    deleteAccount.mockResolvedValue({ ok: true, data: undefined });
  });

  it("rejeita senha vazia ou longa demais antes de tocar o banco", async () => {
    expect(await deleteAccountAction({}, form(""))).toEqual({ error: "Informe sua senha." });
    expect(await deleteAccountAction({}, form("x".repeat(73)))).toEqual({ error: "Informe sua senha." });
    expect(await deleteAccountAction({}, form(null))).toEqual({ error: "Informe sua senha." });
    expect(getUser).not.toHaveBeenCalled();
  });

  it("sem sessão devolve NOT_SIGNED_IN", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    expect((await deleteAccountAction({}, form("certa"))).code).toBe("signed_out");
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("devolve deleted quando o serviço conclui", async () => {
    expect(await deleteAccountAction({}, form("certa"))).toEqual({ deleted: true });
    expect(deleteAccount).toHaveBeenCalledWith(expect.anything(), expect.any(String), "a@b.test", "certa");
  });

  it("repassa o erro do serviço", async () => {
    deleteAccount.mockResolvedValue({ ok: false, error: "Senha incorreta." });
    expect(await deleteAccountAction({}, form("errada"))).toEqual({ error: "Senha incorreta." });
  });

  it("bloqueia a sexta tentativa em 15 minutos do mesmo usuário", async () => {
    const id = crypto.randomUUID();
    getUser.mockResolvedValue({ data: { user: { id, email: "a@b.test" } } });
    deleteAccount.mockResolvedValue({ ok: false, error: "Senha incorreta." });
    for (let i = 0; i < 5; i++) await deleteAccountAction({}, form("errada"));
    expect(await deleteAccountAction({}, form("errada"))).toEqual({ error: "Muitas tentativas. Espere 15 minutos." });
    expect(deleteAccount).toHaveBeenCalledTimes(5);
  });
});
