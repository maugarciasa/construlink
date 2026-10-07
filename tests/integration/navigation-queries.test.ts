import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: createClient }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
import { loadWorkData } from "@/modules/works/queries";

describe("parallel navigation with real RLS", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });
  beforeEach(() => createClient.mockResolvedValue(s.userA.client));

  it("returns the owner's work and only its categories", async () => {
    const result = await loadWorkData(s.workA, (db) => db.from("categories").select("id").eq("work_id", s.workA));
    expect(result.work.id).toBe(s.workA);
    expect(result.data.error).toBeNull();
    expect(result.data.data).toEqual([{ id: s.categoryA }]);
  });

  it("RLS filters another owner's rows even when both reads have started", async () => {
    const content = s.userA.client.from("categories").select("id").eq("work_id", s.workB).then((r) => r);
    await expect(loadWorkData(s.workB, () => content)).rejects.toThrow("NOT_FOUND");
    expect((await content).data).toEqual([]);
    expect((await content).error).toBeNull();
  });

  it.each([randomUUID(), "invalid-id"])("does not return a page for missing or invalid work %s", async (workId) => {
    await expect(loadWorkData(workId, (db) => db.from("categories").select("id").eq("work_id", workId))).rejects.toThrow("NOT_FOUND");
  });

  it("preserves read access to archived works", async () => {
    const updated = await s.userA.client.from("works").update({ status: "archived" }).eq("id", s.workA);
    expect(updated.error).toBeNull();
    const result = await loadWorkData(s.workA, (db) => db.from("categories").select("id").eq("work_id", s.workA));
    expect(result.work.status).toBe("archived");
    expect(result.data.data).toEqual([{ id: s.categoryA }]);
  });

  it("has no cached private response after logout", async () => {
    createClient.mockResolvedValue(s.userB.client);
    await expect(loadWorkData(s.workB, async () => "visible")).resolves.toMatchObject({ data: "visible" });
    expect((await s.userB.client.auth.signOut()).error).toBeNull();
    await expect(loadWorkData(s.workB, async () => "must not render")).rejects.toThrow("NOT_FOUND");
  });
});
