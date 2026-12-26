import { describe, expect, it, vi } from "vitest";
import { loadWorkSummary } from "@/modules/works/summary";
import type { Db } from "@/modules/shared/result";

vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("404"); } }));

const work = { id: "00000000-0000-4000-8000-000000000001", name: "Obra", status: "active", expected_end_on: null, owner_id: "00000000-0000-4000-8000-000000000002" };
const payload = { work, role: "owner", categories: [], months: [], payables: [], members: [], invites: [], publicLinks: [] };
const client = (data: unknown, error: unknown = null) => {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  return { db: { rpc } as unknown as Db, rpc };
};

describe("summary loader", () => {
  it("keeps malformed work IDs as 404 without calling the UUID RPC", async () => {
    const { db, rpc } = client(null, { code: "22P02" });
    await expect(loadWorkSummary("invalid-id", "2026-10-11", db)).rejects.toThrow("404");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("uses one RPC and preserves payable calculation", async () => {
    const bill = { id: work.id, description: "Conta", amount_cents: 123, due_on: "2026-10-10" };
    const { db, rpc } = client({ ...payload, payables: [bill] });
    const result = await loadWorkSummary(work.id, "2026-10-11", db);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_work_summary", { p_work_id: work.id });
    expect(result.data[2]).toEqual({ totalCents: 123, count: 1, overdue: [bill], upcoming: [] });
  });
  it("keeps failed financial reads distinct from empty successful reads", async () => {
    const { db } = client({ ...payload, months: null, payables: null, invites: null });
    const { data } = await loadWorkSummary(work.id, "2026-10-11", db);
    expect(data[0]).toEqual({ data: [], error: null });
    expect(data[1].error).toBeTruthy();
    expect(data[1].data).toBeNull();
    expect(data[2]).toBeNull();
    expect(data[4]?.ok).toBe(false);
  });
  it("returns launcher access without inventing financial data", async () => {
    const { db } = client({ ...payload, role: "launcher", categories: null, months: null, payables: null, members: null, invites: null, publicLinks: null });
    expect((await loadWorkSummary(work.id, "2026-10-11", db)).role).toBe("launcher");
  });
  it("treats absent access as not found and refuses malformed or failed RPC data", async () => {
    await expect(loadWorkSummary(work.id, "2026-10-11", client(null).db)).rejects.toThrow("404");
    await expect(loadWorkSummary(work.id, "2026-10-11", client({}).db)).rejects.toThrow();
    await expect(loadWorkSummary(work.id, "2026-10-11", client(payload, { message: "failure" }).db)).rejects.toThrow();
  });
});
