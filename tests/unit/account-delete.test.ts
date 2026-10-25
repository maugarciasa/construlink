import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE_ERROR, deleteAccount, WRONG_PASSWORD } from "@/modules/account/service";
import type { Db } from "@/modules/shared/result";

function fakeDb({ signInError = null as unknown, pages = [[] as string[]], workPages = [[] as string[]], workError = null as unknown, workRemoveError = null as unknown, removeError = null as unknown, rpcError = null as unknown, orphanFiles = [] as string[], listError = null as unknown } = {}) {
  const range = vi.fn(async (from: number) => ({ data: (pages[from / 1000] ?? []).map((storage_path) => ({ storage_path })), error: null }));
  const remove = vi.fn(async () => ({ data: [], error: removeError }));
  const rpc = vi.fn(async () => ({ data: null, error: rpcError }));
  const signOut = vi.fn(async () => ({ error: null }));
  const signIn = vi.fn<(credentials: { email: string; password: string }) => Promise<{ data: object; error: unknown }>>(async () => ({ data: {}, error: signInError }));
  const workRange = vi.fn(async (from: number) => ({ data: (workPages[from / 1000] ?? []).map((storage_path) => ({ storage_path })), error: workError }));
  const workRemove = vi.fn<(paths: string[]) => Promise<{ data: never[]; error: unknown }>>(async () => ({ data: [], error: workRemoveError }));
  const filters: Array<[string, string, string]> = [];
  const db = {
    auth: { signInWithPassword: signIn, signOut },
    from: (table: string) => ({ select: () => ({ eq: (column: string, value: string) => {
      filters.push([table, column, value]);
      return { order: () => ({ range: table === "work_files" ? workRange : range }) };
    } }) }),
    storage: { from: (bucket: string) => ({ remove: bucket === "work-files" ? workRemove : remove,
      list: async (prefix: string, options: { offset: number; limit: number }) => ({ error: listError, data: bucket === "work-files" ? orphanFiles.slice(options.offset, options.offset + options.limit).map((name) => ({ name, id: "object" })) : [] }),
    }) },
    rpc,
  };
  return { db: db as unknown as Db, signIn, range, remove, workRange, workRemove, filters, rpc, signOut };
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

  it("remove todas as páginas dos arquivos do dono, inclusive enviados por lançador, antes da RPC", async () => {
    const full = Array.from({ length: 1000 }, (_, i) => `u1/obra/${i}.pdf`);
    const f = fakeDb({ workPages: [full, ["u1/obra/ultima.jpg"]] });
    expect((await deleteAccount(f.db, "u1", "a@b.test", "certa")).ok).toBe(true);
    expect(f.filters).toContainEqual(["work_files", "owner_id", "u1"]);
    expect(f.workRange.mock.calls.map(([from]) => from)).toEqual([0, 1000, 2000]);
    expect(f.workRemove).toHaveBeenCalledTimes(2);
    expect(f.workRemove).toHaveBeenLastCalledWith(["u1/obra/ultima.jpg"]);
    expect(f.workRemove.mock.invocationCallOrder[1]).toBeLessThan(f.rpc.mock.invocationCallOrder[0]);
  });

  it("falha ao remover work-files impede exclusão e logout", async () => {
    const f = fakeDb({ workPages: [["u1/obra/a.pdf"]], workRemoveError: { message: "storage down" } });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "certa")).toEqual({ ok: false, error: DELETE_ERROR });
    expect(f.rpc).not.toHaveBeenCalled();
    expect(f.signOut).not.toHaveBeenCalled();
  });

  it("falha ao listar work-files impede exclusão", async () => {
    const f = fakeDb({ workError: { message: "database down" } });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "certa")).toEqual({ ok: false, error: DELETE_ERROR });
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("remove objetos órfãos paginados sem perder itens por deslocamento após delete", async () => {
    const names = Array.from({ length: 1001 }, (_, i) => `orphan-${i}.pdf`);
    const f = fakeDb({ orphanFiles: names });
    expect((await deleteAccount(f.db, "u1", "a@b.test", "certa")).ok).toBe(true);
    expect(f.workRemove.mock.calls.flatMap((args) => args[0])).toEqual(names.map((name) => `u1/${name}`));
  });

  it("falha ao listar órfãos impede RPC", async () => {
    const f = fakeDb({ listError: { message: "storage offline" } });
    expect((await deleteAccount(f.db, "u1", "a@b.test", "certa")).ok).toBe(false);
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("falha na RPC devolve erro genérico", async () => {
    const f = fakeDb({ rpcError: { message: "boom" } });
    expect(await deleteAccount(f.db, "u1", "a@b.test", "certa")).toEqual({ ok: false, error: DELETE_ERROR });
    expect(f.signOut).not.toHaveBeenCalled();
  });
});
