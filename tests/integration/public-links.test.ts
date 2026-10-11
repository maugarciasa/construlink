import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { createScenario, getLocalCredentials, type Scenario } from "../helpers/scenario";
import { createPublicLink, listPublicLinks, loadPublicSummary, revokePublicLink } from "@/modules/transparency/service";

describe("link público de transparência", () => {
  let s: Scenario;
  beforeAll(async () => { s = await createScenario(); });
  afterAll(async () => { await s?.cleanup(); });
  const anon = () => { const c = getLocalCredentials(); return createClient(c.url, c.publishableKey, { auth: { persistSession: false } }); };
  const input = (workId: string) => ({ workId, title: "Família", showTotals: true, showCategories: true, showBudget: false, showProgress: true, expiresInDays: 30 as const });

  it("dono cria; anônimo lê o resumo; revogado vira null", async () => {
    const created = await createPublicLink(s.userA.client, input(s.workA));
    if (!created.ok) throw new Error(created.error);
    const summary = await loadPublicSummary(anon() as never, created.data.token);
    expect(summary).toMatchObject({ title: "Família", status: "active" });
    expect(summary?.budget).toBeUndefined();
    expect((await revokePublicLink(s.userA.client, created.data.token)).ok).toBe(true);
    expect(await loadPublicSummary(anon() as never, created.data.token)).toBeNull();
  });

  it("andamento: último percentual do diário, sem o texto; desligado não aparece", async () => {
    const entries = await s.userA.client.from("work_diary_entries").insert([
      { owner_id: s.userA.id, work_id: s.workA, entry_on: "2026-10-01", note: "SEGREDO-DIARIO", progress_pct: 40 },
      { owner_id: s.userA.id, work_id: s.workA, entry_on: "2026-10-03", note: "SEGREDO-DIARIO", progress_pct: 55 },
    ]);
    if (entries.error) throw entries.error;
    const on = await createPublicLink(s.userA.client, input(s.workA));
    const off = await createPublicLink(s.userA.client, { ...input(s.workA), showProgress: false });
    if (!on.ok || !off.ok) throw new Error("link não criado");
    const summary = await loadPublicSummary(anon() as never, on.data.token);
    expect(summary?.progress).toEqual({ percent: 55, asOf: "2026-10-03" });
    expect(JSON.stringify(summary)).not.toContain("SEGREDO-DIARIO");
    expect((await loadPublicSummary(anon() as never, off.data.token))?.progress).toBeUndefined();
    const listed = await listPublicLinks(s.userA.client, s.workA);
    expect(listed.ok && listed.data.map((l) => l.showProgress).sort()).toEqual([false, true]);
  });

  it("outro usuário não cria link para a obra alheia nem lista os links do dono", async () => {
    const denied = await createPublicLink(s.userB.client, input(s.workA));
    expect(denied.ok).toBe(false);
    const own = await createPublicLink(s.userA.client, input(s.workA));
    expect(own.ok).toBe(true);
    const listed = await listPublicLinks(s.userB.client, s.workA);
    expect(listed.ok && listed.data).toEqual([]);
  });

  it("token malformado e inexistente dão null", async () => {
    expect(await loadPublicSummary(anon() as never, "não-é-uuid")).toBeNull();
    expect(await loadPublicSummary(anon() as never, crypto.randomUUID())).toBeNull();
  });

  it("escolher nada para mostrar é recusado", async () => {
    const r = await createPublicLink(s.userA.client, { ...input(s.workA), showTotals: false, showCategories: false, showBudget: false, showProgress: false });
    expect(r.ok).toBe(false);
  });
});
