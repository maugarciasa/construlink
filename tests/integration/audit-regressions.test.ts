import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { execFileSync, spawn } from "node:child_process";
import type { Database } from "@/types/database.generated";
import { deleteWork } from "@/modules/works/service";
import { saveAgreement } from "@/modules/professionals/service";
import { buildReport } from "@/modules/reports/build-report";
import { loadReportData } from "@/modules/reports/service";
import { createScenario, getLocalCredentials, type Scenario } from "../helpers/scenario";

describe("audit regressions", () => {
  let s: Scenario;
  beforeEach(async () => { s = await createScenario(); });
  afterEach(async () => { await s?.cleanup(); });

  // Intercept only transport timing: every request still reaches the real local database.
  async function clientWithFetch(fetcher: typeof fetch) {
    const credentials = getLocalCredentials();
    const client = createClient<Database>(credentials.url, credentials.publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { fetch: fetcher },
    });
    const session = (await s.userA.client.auth.getSession()).data.session!;
    const result = await client.auth.setSession(session);
    if (result.error) throw result.error;
    return client;
  }

  it("keeps an expense committed between the empty check and the work deletion", async () => {
    let inserted = false;
    const client = await clientWithFetch(async (url, options) => {
      if (!inserted && (options?.method === "DELETE" || String(url).includes("/rpc/delete_empty_work"))) {
        inserted = true;
        const result = await s.userA.client.from("expenses").insert({
          owner_id: s.userA.id, work_id: s.workA, category_id: s.categoryA,
          amount_cents: 9900, description: "Concurrent expense",
        });
        if (result.error) throw result.error;
      }
      return fetch(url, options);
    });
    expect(await deleteWork(client, s.workA)).toEqual({ ok: false, error: "A obra tem despesas. Arquive em vez de excluir." });
    expect((await s.userA.client.from("works").select("id").eq("id", s.workA)).data).toHaveLength(1);
    expect((await s.userA.client.from("expenses").select("amount_cents").eq("work_id", s.workA)).data).toEqual([{ amount_cents: 9900 }]);
  });

  it.runIf(process.env.CONSTRULINK_E2E_NAVIGATION_ISOLATED === "1")("waits for an in-flight expense before checking whether the work is empty", async () => {
    const database = "supabase_db_construlink-navigation-gate";
    const writer = spawn("docker", ["exec", "-i", database, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], { windowsHide: true });
    const finished = new Promise<void>((resolve, reject) => {
      writer.on("error", reject);
      writer.on("close", (code) => code === 0 ? resolve() : reject(new Error(`Expense writer exited ${code}`)));
    });
    const ready = new Promise<void>((resolve, reject) => {
      let output = "";
      const timeout = setTimeout(() => reject(new Error("Expense writer did not acquire the FK lock")), 5000);
      writer.stdout.on("data", (data) => {
        output += data;
        if (output.includes("expense-lock-ready")) { clearTimeout(timeout); resolve(); }
      });
      writer.on("error", (error) => { clearTimeout(timeout); reject(error); });
      writer.on("close", () => { clearTimeout(timeout); reject(new Error("Expense writer closed before acquiring the FK lock")); });
    });
    writer.stdin.write(`BEGIN;
      INSERT INTO public.expenses (owner_id, work_id, category_id, amount_cents, description)
      VALUES ('${s.userA.id}', '${s.workA}', '${s.categoryA}', 7700, 'In-flight expense');
      \\echo expense-lock-ready
    `);
    let deletion: ReturnType<typeof deleteWork> | undefined;
    try {
      await ready;
      deletion = deleteWork(s.userA.client, s.workA);
      // Observe the actual database wait, rather than assuming the HTTP request has arrived after a delay.
      await expect.poll(() => execFileSync("docker", ["exec", database, "psql", "-U", "postgres", "-d", "postgres", "-Atc",
        "select exists (select 1 from pg_stat_activity where query like '%delete_empty_work%' and wait_event_type = 'Lock')",
      ], { encoding: "utf8", windowsHide: true }).trim(), { timeout: 5000 }).toBe("t");
    } finally {
      writer.stdin.end("COMMIT;\n");
      await finished;
    }
    expect(await deletion).toEqual({ ok: false, error: "A obra tem despesas. Arquive em vez de excluir." });
    expect((await s.userA.client.from("expenses").select("amount_cents").eq("work_id", s.workA)).data).toEqual([{ amount_cents: 7700 }]);
  });

  it("serializes concurrent agreement saves with equivalent names", async () => {
    let arrivals = 0;
    let release!: () => void;
    const ready = new Promise<void>((resolve) => { release = resolve; });
    const client = await clientWithFetch(async (url, options) => {
      const legacyRead = String(url).includes("/professional_agreements?") && options?.method === "GET";
      const rpc = String(url).includes("/rpc/save_professional_agreement");
      if (legacyRead || rpc) {
        const response = legacyRead ? await fetch(url, options) : null;
        if (++arrivals === 2) release();
        await ready;
        if (response) return response;
      }
      return fetch(url, options);
    });
    const base = { workId: s.workA, kind: "empreitada", agreedCents: 10000 };
    const results = await Promise.all([
      saveAgreement(client, s.userA.id, { ...base, name: "Zé Pedreiro" }),
      saveAgreement(client, s.userA.id, { ...base, name: " zé  pedreiro " }),
    ]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(new Set(results.map((result) => result.ok && result.data.id)).size).toBe(1);
    const rows = await s.userA.client.from("professional_agreements").select("id, agreed_cents").eq("work_id", s.workA);
    expect(rows.error).toBeNull();
    expect(rows.data).toHaveLength(1);
    expect(rows.data?.[0].agreed_cents).toBe(10000);
  });

  it("includes the category beyond the API row limit in report rows and totals", async () => {
    const categories = Array.from({ length: 1000 }, (_, position) => ({
      owner_id: s.userA.id, work_id: s.workA, name: `Category ${position}`, kind: "other", position: position + 1,
    }));
    const inserted = await s.userA.client.from("categories").insert(categories);
    expect(inserted.error).toBeNull();
    const last = await s.userA.client.from("categories").select("id").eq("work_id", s.workA).eq("name", "Category 999").single();
    if (last.error) throw last.error;
    const expense = await s.userA.client.from("expenses").insert({
      owner_id: s.userA.id, work_id: s.workA, category_id: last.data.id,
      amount_cents: 12345, description: "Beyond the first page",
    });
    expect(expense.error).toBeNull();
    const loaded = await loadReportData(s.userA.client, s.workA, {});
    if (!loaded.ok) throw new Error(loaded.error);
    expect(loaded.data.categories).toHaveLength(1001);
    const report = buildReport({ ...loaded.data, filters: {}, today: "2026-10-10" });
    expect(report.expenses.find((row) => row.description === "Beyond the first page")?.category).toBe("Category 999");
    expect(report.totals.spentCents).toBe(12345);
  });
});
