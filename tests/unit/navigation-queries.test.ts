import { beforeEach, expect, it, vi } from "vitest";

const { createClient, missing } = vi.hoisted(() => ({ createClient: vi.fn(), missing: vi.fn(() => { throw new Error("NOT_FOUND"); }) }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: createClient }));
vi.mock("next/navigation", () => ({ notFound: missing }));
import { loadWorkData } from "@/modules/works/queries";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

const auth = { getClaims: async () => ({ data: { claims: { sub: "other-user" } } }) };

beforeEach(() => vi.clearAllMocks());

it("starts dependent page reads before the work reply and waits for both", async () => {
  const work = deferred<{ data: { id: string; name: string; status: string; owner_id: string } }>();
  const content = deferred<string[]>();
  const workStarted = deferred<void>();
  const contentStarted = deferred<void>();
  const db = { auth, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => { workStarted.resolve(); return work.promise; } }) }) }) };
  createClient.mockResolvedValue(db);
  const result = loadWorkData("work", (client) => {
    expect(client).toBe(db);
    contentStarted.resolve();
    return content.promise;
  });
  await Promise.all([workStarted.promise, contentStarted.promise]);
  let complete = false;
  void result.then(() => { complete = true; });
  content.resolve(["category"]);
  await Promise.resolve();
  expect(complete).toBe(false);
  work.resolve({ data: { id: "work", name: "Casa", status: "active", owner_id: "other-user" } });
  expect(await result).toMatchObject({ work: { id: "work" }, data: ["category"] });
  expect(createClient).toHaveBeenCalledTimes(1);
});

it("never returns content for an inaccessible work", async () => {
  createClient.mockResolvedValue({ auth, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) });
  await expect(loadWorkData("foreign", async () => ["must not render"])).rejects.toThrow("NOT_FOUND");
});

it("propagates a failed content read rather than hanging", async () => {
  createClient.mockResolvedValue({ auth, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "work", owner_id: "other-user" } }) }) }) }) });
  await expect(loadWorkData("work", async () => { throw new Error("network failed"); })).rejects.toThrow("network failed");
});

it("reads the guest's work_members role alongside the work, not after it", async () => {
  const work = deferred<{ data: { id: string; owner_id: string } }>();
  const started: string[] = [];
  const db = {
    auth,
    from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: () => {
      started.push(table);
      return table === "works" ? work.promise : Promise.resolve({ data: { role: "launcher" } });
    } }) }) }),
  };
  createClient.mockResolvedValue(db);
  const result = loadWorkData("work", async () => null);
  await vi.waitFor(() => expect(started).toEqual(["works", "work_members"]));
  work.resolve({ data: { id: "work", owner_id: "owner-user" } });
  expect(await result).toMatchObject({ role: "launcher" });
});
