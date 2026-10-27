import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { createInvite, acceptInvite } from "@/modules/sharing/service";
import type { Db } from "@/modules/shared/result";
import type { Json } from "@/types/database.generated";

// The SQL contract is exercised before its additive migration exists (RED).
const read = (db: Db, workId: string) => (db.rpc as unknown as (
  name: string, args: { p_work_id: string },
) => Promise<{ data: Record<string, Json> | null; error: unknown }>)("get_work_summary", { p_work_id: workId });

describe("work summary conditional RPC with RLS", () => {
  let s: Scenario;
  beforeEach(async () => { s = await createScenario(); });
  afterEach(async () => { await s?.cleanup(); });

  async function invite(user: Scenario["userB"], role: "viewer" | "launcher") {
    const link = await createInvite(s.userA.client, s.workA, role);
    if (!link.ok) throw new Error(link.error);
    expect((await acceptInvite(user.client, link.data.token)).ok).toBe(true);
  }

  it("owner gets financial and settings data; viewer gets only financial data; launcher gets only access", async () => {
    const viewer = await s.addUser();
    await invite(viewer, "viewer");
    await invite(s.userB, "launcher");
    expect((await s.userA.client.from("expenses").insert({ owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA, amount_cents: 12300, description: "Do dono", paid: false, due_on: "2026-10-20" })).error).toBeNull();
    const owner = await read(s.userA.client, s.workA);
    expect(owner.error).toBeNull();
    expect(owner.data).toMatchObject({ role: "owner", work: { id: s.workA }, categories: [{ spent_cents: 12300 }], payables: [{ description: "Do dono" }] });
    expect(owner.data?.members).toHaveLength(2);
    const other = await read(viewer.client, s.workA);
    expect(other.error).toBeNull();
    expect(other.data).toMatchObject({ role: "viewer", categories: owner.data?.categories, months: owner.data?.months, payables: owner.data?.payables, members: null, invites: null, publicLinks: null });
    const launcher = await read(s.userB.client, s.workA);
    expect(launcher.error).toBeNull();
    expect(launcher.data).toMatchObject({ role: "launcher", categories: null, months: null, payables: null, members: null, invites: null, publicLinks: null });
  });

  it("denies foreign, nonexistent and revoked works and preserves archived access", async () => {
    expect((await read(s.userB.client, s.workA)).error).toBeNull();
    expect((await read(s.userB.client, s.workA)).data).toBeNull();
    expect((await read(s.userA.client, "00000000-0000-4000-8000-000000000000")).data).toBeNull();
    await invite(s.userB, "viewer");
    expect((await s.userA.client.from("works").update({ status: "archived" }).eq("id", s.workA)).error).toBeNull();
    expect((await read(s.userB.client, s.workA)).data).toMatchObject({ role: "viewer", work: { status: "archived" } });
    expect((await s.userA.client.from("work_members").delete().eq("work_id", s.workA).eq("user_id", s.userB.id)).error).toBeNull();
    expect((await read(s.userB.client, s.workA)).data).toBeNull();
  });

  it("does not truncate payable expenses at the API 1000-row cap", async () => {
    for (let offset = 0; offset < 1001; offset += 500) {
      const rows = Array.from({ length: Math.min(500, 1001 - offset) }, (_, i) => ({ owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA, amount_cents: 100, description: `Conta ${offset + i}`, paid: false, due_on: "2026-10-20" }));
      expect((await s.userA.client.from("expenses").insert(rows)).error).toBeNull();
    }
    const result = await read(s.userA.client, s.workA);
    expect(result.error).toBeNull();
    expect(result.data?.payables).toHaveLength(1001);
    expect(result.data?.categories).toMatchObject([{ spent_cents: 100100 }]);
  });

  it("preserves settings order and excludes accepted/expired invites and expired links", async () => {
    await invite(s.userB, "viewer");
    const pending = await createInvite(s.userA.client, s.workA, "launcher");
    if (!pending.ok) throw new Error(pending.error);
    expect((await s.userA.client.from("work_public_links").insert([{ work_id: s.workA, title: "Válido" }, { work_id: s.workA, title: "Expirado", expires_at: "2020-01-01T00:00:00Z" }])).error).toBeNull();
    const result = await read(s.userA.client, s.workA);
    expect(result.error).toBeNull();
    expect(result.data?.invites).toMatchObject([{ token: pending.data.token, inviteeEmail: null }]);
    expect(result.data?.publicLinks).toMatchObject([{ title: "Válido", showTotals: true }]);
  });
});
