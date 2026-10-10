import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE_ERROR, deleteAccount, WRONG_PASSWORD } from "@/modules/account/service";
import type { Db } from "@/modules/shared/result";

function fakeDb({ signInError = null as unknown, pages = [[] as string[]], removeError = null as unknown, rpcError = null as unknown } = {}) {
  const range = vi.fn(async (from: number) => ({ data: (pages[from / 1000] ?? []).map((storage_path) => ({ storage_path })), error: null }));
  const remove = vi.fn(async () => ({ data: [], error: removeError }));
  const rpc = vi.fn(async () => ({ data: null, error: rpcError }));
  const signOut = vi.fn(async () => ({ error: null }));
  const signIn = vi.fn<(credentials: { email: string; password: string }) => Promise<{ data: object; error: unknown }>>(async () => ({ data: {}, error: signInError }));
  const db = {
    auth: { signInWithPassword: signIn, signOut },
    from: () => ({ select: () => ({ eq: () => ({ order: () => ({ range }) }) }) }),
    storage: { from: () => ({ remove }) },
    rpc,
  };
  return { db: db as unknown as Db, signIn, range, remove, rpc, signOut };
}

describe("exclusão de conta", () => {
  beforeEach(() => vi.clearAllMocks());

  it("senha errada não toca Storage nem banco", async () => {
    const f = fakeDb({ signInError: { code: "invalid_credentials", message: "Invalid login credentials" } });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "errada")).toEqual({ ok: false, error: WRONG_PASSWORD });
    expect(f.remove).not.toHaveBeenCalled();
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("outro erro na reautenticação devolve erro genérico, sem tocar Storage nem banco", async () => {
    const f = fakeDb({ signInError: { code: "over_request_rate_limit", message: "rate limit" } });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "certa")).toEqual({ ok: false, error: DELETE_ERROR });
    expect(f.remove).not.toHaveBeenCalled();
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("falha no Storage não apaga a conta", async () => {
    const f = fakeDb({ pages: [["u1/e1/r1.jpg"]], removeError: new Error("storage down") });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "certa")).toEqual({ ok: false, error: DELETE_ERROR });
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("apaga as fotos de todas as páginas, depois a conta, depois a sessão local", async () => {
    const full = Array.from({ length: 1000 }, (_, i) => `u1/e/${i}.jpg`);
    const f = fakeDb({ pages: [full, ["u1/e/ultima.jpg"]] });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "certa")).toEqual({ ok: true, data: undefined });
    expect(f.signIn).toHaveBeenCalledWith({ email: "a@b.test", password: "certa" });
    expect(f.remove).toHaveBeenCalledTimes(2);
    expect(f.remove).toHaveBeenLastCalledWith(["u1/e/ultima.jpg", "u1/e/ultima.jpg.thumb.webp"]);
    expect(f.rpc).toHaveBeenCalledWith("delete_my_account");
    expect(f.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("sem fotos não chama o Storage", async () => {
    const f = fakeDb();
    expect((await deleteAccount(f.db, "u1", "a@b.test", "certa")).ok).toBe(true);
    expect(f.remove).not.toHaveBeenCalled();
  });

  it("falha na RPC devolve erro genérico", async () => {
    const f = fakeDb({ rpcError: { message: "boom" } });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "certa")).toEqual({ ok: false, error: DELETE_ERROR });
    expect(f.signOut).not.toHaveBeenCalled();
  });
});
