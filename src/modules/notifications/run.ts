import { logActionError } from "@/lib/log";
import type { Db } from "@/modules/shared/result";
import { isPushServiceUrl } from "./schemas";
import { buildPayload, type AlertKind, type DueAlertGroup, type PushEndpoint, type PushPayload } from "./message";

export type PushSender = (endpoint: PushEndpoint, payload: PushPayload) => Promise<"sent" | "gone" | "failed">;

interface ClaimRow {
  o_user_id: string; o_work_id: string; o_work_name: string; o_kind: string;
  o_count: number; o_total_cents: number; o_endpoints: PushEndpoint[] | null; o_days_before: number;
  o_expense_ids: string[] | null;
}

const ALERT_KINDS: ReadonlySet<string> = new Set<AlertKind>(["antes", "hoje", "vencida"]);
const isAlertKind = (kind: string): kind is AlertKind => ALERT_KINDS.has(kind);
const CONCURRENCY = 8;

async function runBounded<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += limit) {
    await Promise.all(items.slice(i, i + limit).map(fn));
  }
}

export async function runDueAlerts(db: Db, secret: string, send: PushSender) {
  const claimed = await db.rpc("claim_due_alerts", { p_secret: secret });
  if (claimed.error) throw new Error(`claim_due_alerts: ${claimed.error.code}`);
  const rows = (claimed.data ?? []) as ClaimRow[];
  const stats = { groups: rows.length, sent: 0, gone: 0, failed: 0 };
  const dead = new Set<string>();

  await runBounded(rows, CONCURRENCY, async (row) => {
    // the RPC types o_kind as text: an unknown kind would build a wrong message, so it is skipped
    if (!isAlertKind(row.o_kind)) {
      logActionError("cron/vencimentos unknown kind", { code: row.o_kind });
      return;
    }
    const group: DueAlertGroup = {
      userId: row.o_user_id, workId: row.o_work_id, workName: row.o_work_name,
      kind: row.o_kind, count: row.o_count, totalCents: Number(row.o_total_cents),
      daysBefore: row.o_days_before, endpoints: row.o_endpoints ?? [],
    };
    const payload = buildPayload(group);
    let delivered = 0;
    let failedHere = 0;

    await runBounded(group.endpoints, CONCURRENCY, async (endpoint) => {
      // rows can be inserted straight through PostgREST, bypassing the action's schema: never POST to an unknown host
      if (!isPushServiceUrl(endpoint.endpoint)) {
        stats.failed += 1;
        failedHere += 1;
        return;
      }
      const outcome = await send(endpoint, payload);
      if (outcome === "gone") dead.add(endpoint.endpoint);
      if (outcome === "sent") delivered += 1;
      if (outcome === "failed") failedHere += 1;
      stats[outcome === "sent" ? "sent" : outcome === "gone" ? "gone" : "failed"] += 1;
    });

    // Release desmarca o aviso (ninguém recebeu por falha de envio, nova execução tenta de novo);
    // mark confirma o envio (um aparelho recebeu, ou não há mais a quem enviar) e fecha o lease.
    if (row.o_expense_ids?.length) {
      if (delivered === 0 && failedHere > 0) {
        const released = await db.rpc("release_due_alerts", { p_secret: secret, p_expense_ids: row.o_expense_ids, p_kind: group.kind });
        if (released.error) logActionError("cron/vencimentos release_due_alerts", released.error);
      } else {
        // enviado (ou sem aparelho vivo): confirma. Se isto falhar, o lease vence e o aviso pode repetir; nunca se perde.
        const marked = await db.rpc("mark_due_alerts_sent", { p_secret: secret, p_expense_ids: row.o_expense_ids, p_kind: group.kind });
        if (marked.error) logActionError("cron/vencimentos mark_due_alerts_sent", marked.error);
      }
    }
  });

  if (dead.size) {
    const dropped = await db.rpc("drop_dead_subscriptions", { p_secret: secret, p_endpoints: [...dead] });
    if (dropped.error) logActionError("cron/vencimentos drop_dead_subscriptions", dropped.error);
  }
  return stats;
}
