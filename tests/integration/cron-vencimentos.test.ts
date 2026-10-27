import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, getLocalCredentials, type Scenario } from "../helpers/scenario";
import { createClient } from "@supabase/supabase-js";
import { runDueAlerts } from "@/modules/notifications/run";
import { saveSubscription } from "@/modules/notifications/service";
import { saveExpense } from "@/modules/expenses/service";
import { todayISO } from "@/lib/format";

describe("cron de vencimentos (banco real)", () => {
  let s: Scenario;
  const JOB_PASS_FIXTURE = "x".repeat(32);
  const sent: string[] = [];
  const send = async (e: { endpoint: string }) => { sent.push(e.endpoint); return "sent" as const; };

  beforeAll(async () => {
    s = await createScenario();
    // app_private não é exposto pela API: o segredo do job entra por SQL direto no stack efêmero.
    s.sql(`insert into app_private.job_secrets (name, secret_sha256) values ('vencimentos', '${createHash("sha256").update(JOB_PASS_FIXTURE).digest("hex")}') on conflict (name) do update set secret_sha256 = excluded.secret_sha256`);
    await saveSubscription(s.userA.client, s.userA.id, { endpoint: "https://fcm.googleapis.com/fcm/send/integ-1", keys: { p256dh: "a".repeat(30), auth: "b".repeat(12) } });
    await saveExpense(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, occurredOn: todayISO(), amountCents: 3000, description: "Vence hoje", paid: false, dueOn: todayISO() });
  });
  afterAll(async () => { await s?.cleanup(); });

  const anon = () => { const c = getLocalCredentials(); return createClient(c.url, c.publishableKey, { auth: { persistSession: false } }); };

  it("avisa uma vez e não repete no mesmo dia", async () => {
    const first = await runDueAlerts(anon() as never, JOB_PASS_FIXTURE, send);
    expect(first.sent).toBeGreaterThanOrEqual(1);
    expect(sent).toContain("https://fcm.googleapis.com/fcm/send/integ-1");
    const second = await runDueAlerts(anon() as never, JOB_PASS_FIXTURE, send);
    expect(second).toEqual({ groups: 0, sent: 0, gone: 0, failed: 0 });
  });

  it("aviso reclamado e não enviado volta após o lease; enviado nunca volta", async () => {
    await saveExpense(s.userA.client, s.userA.id, { workId: s.workA, categoryId: s.categoryA, occurredOn: todayISO(), amountCents: 4000, description: "Vence hoje 2", paid: false, dueOn: todayISO() });
    const crash = async () => { throw new Error("processo caiu"); };
    await expect(runDueAlerts(anon() as never, JOB_PASS_FIXTURE, crash as never)).rejects.toThrow("processo caiu");
    expect(await runDueAlerts(anon() as never, JOB_PASS_FIXTURE, send)).toEqual({ groups: 0, sent: 0, gone: 0, failed: 0 });
    s.sql("update app_private.notification_log set claimed_at = now() - interval '20 minutes' where sent_at is null");
    const retry = await runDueAlerts(anon() as never, JOB_PASS_FIXTURE, send);
    expect(retry.sent).toBeGreaterThanOrEqual(1);
    expect(await runDueAlerts(anon() as never, JOB_PASS_FIXTURE, send)).toEqual({ groups: 0, sent: 0, gone: 0, failed: 0 });
  });

  it("segredo errado é recusado pelo banco", async () => {
    await expect(runDueAlerts(anon() as never, "y".repeat(32), send)).rejects.toThrow(/claim_due_alerts/);
  });
});
