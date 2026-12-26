import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { listCounterparties, listRecentCounterparties } from "@/modules/expenses/service";
import { createInvite, acceptInvite } from "@/modules/sharing/service";
import type { Db } from "@/modules/shared/result";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

describe("distinct counterparties with real RLS", () => {
  let s: Scenario;
  beforeEach(async () => { s = await createScenario(); });
  afterEach(async () => { await s?.cleanup(); });

  async function insert(client: Db, names: (string | null)[]) {
    for (let from = 0; from < names.length; from += 500) {
      const rows = names.slice(from, from + 500).map((counterparty, i) => ({
        owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA,
        occurred_on: "2026-10-11", amount_cents: 100, description: `Compra ${from + i}`, counterparty, paid: false, due_on: "2026-10-11",
      }));
      expect((await client.from("expenses").insert(rows)).error).toBeNull();
    }
  }

  async function invite(user: Scenario["userB"], role: "viewer" | "launcher") {
    const link = await createInvite(s.userA.client, s.workA, role);
    if (!link.ok) throw new Error(link.error);
    const accepted = await acceptInvite(user.client, link.data.token);
    if (!accepted.ok) throw new Error(accepted.error);
  }

  it("returns one row for 2500 duplicate expenses", async () => {
    await insert(s.userA.client, Array(2500).fill("Fornecedor único"));
    const response = await s.userA.client.from("work_counterparties").select("counterparty").eq("work_id", s.workA);
    expect(response.error).toBeNull();
    expect(response.data).toEqual([{ counterparty: "Fornecedor único" }]);
    expect(await listCounterparties(s.userA.client, s.workA)).toEqual(["Fornecedor único"]);
    if (process.env.CONSTRULINK_AUDIT_METRICS === "1" && process.env.CONSTRULINK_E2E_NAVIGATION_ISOLATED === "1") {
      const oldRows: unknown[] = [];
      let requests = 0;
      for (let offset = 0; offset < 2500; offset += 1000) {
        const old = await s.userA.client.from("expenses").select("counterparty").eq("work_id", s.workA).not("counterparty", "is", null).order("counterparty").range(offset, offset + 999);
        expect(old.error).toBeNull();
        oldRows.push(...old.data!);
        requests++;
      }
      // EXPLAIN uses the same authenticated role and subject as the HTTP reads above.
      const plan = execFileSync("docker", ["exec", "supabase_db_construlink-navigation-gate", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c",
        `begin; set local role authenticated; select set_config('request.jwt.claim.sub', '${s.userA.id}', true); explain (analyze, buffers) select counterparty from public.work_counterparties where work_id = '${s.workA}' order by counterparty limit 1000; rollback;`,
      ], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      writeFileSync(".superpowers/sdd/2026-10-11-correcao-auditoria-react/counterparty-metrics.json", JSON.stringify({
        before: { requests, rows: oldRows.length, jsonBytes: Buffer.byteLength(JSON.stringify(oldRows)) },
        after: { requests: 1, rows: response.data?.length, jsonBytes: Buffer.byteLength(JSON.stringify(response.data)) },
        plan,
      }, null, 2));
    }
  });

  it("recentes: o último lançado vem primeiro e o lançador só vê os dele", async () => {
    await insert(s.userA.client, ["Zebra"]);
    await insert(s.userA.client, [null]);
    await insert(s.userA.client, ["Ana"]);
    await insert(s.userA.client, ["Zebra"]);
    expect(await listRecentCounterparties(s.userA.client, s.workA)).toEqual(["Zebra", "Ana"]);
    await invite(s.userB, "launcher");
    expect(await listRecentCounterparties(s.userB.client, s.workA)).toEqual([]);
  });

  it("keeps 1001 distinct names including the last page", async () => {
    await insert(s.userA.client, Array.from({ length: 1001 }, (_, i) => `Nome ${String(i).padStart(4, "0")}`));
    const names = await listCounterparties(s.userA.client, s.workA);
    expect(names).toHaveLength(1001);
    expect(names[1000]).toBe("Nome 1000");
  });

  it("preserves exact spelling and ignores only null", async () => {
    await insert(s.userA.client, [null, "Zebra", "Água", "agua", " Agua", "Água"]);
    expect(await listCounterparties(s.userA.client, s.workA)).toEqual([" Agua", "agua", "Água", "Zebra"]);
    expect(await listCounterparties(s.userA.client, s.workB)).toEqual([]);
  });

  it("owner and viewer see visible names, launcher sees only their own, removal revokes access", async () => {
    const viewer = await s.addUser();
    await insert(s.userA.client, ["Somente dono"]);
    expect(await listCounterparties(s.userB.client, s.workA)).toEqual([]);
    await invite(s.userB, "launcher");
    await invite(viewer, "viewer");
    await insert(s.userB.client, ["Do lançador", "Do lançador"]);
    expect(await listCounterparties(s.userB.client, s.workA)).toEqual(["Do lançador"]);
    expect(await listCounterparties(s.userA.client, s.workA)).toEqual(["Do lançador", "Somente dono"]);
    expect(await listCounterparties(viewer.client, s.workA)).toEqual(["Do lançador", "Somente dono"]);
    expect((await s.userA.client.from("work_members").delete().eq("work_id", s.workA).eq("user_id", s.userB.id)).error).toBeNull();
    expect(await listCounterparties(s.userB.client, s.workA)).toEqual([]);
  });
});
