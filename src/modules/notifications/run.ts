import { logActionError } from "@/lib/log";
import type { Db } from "@/modules/shared/result";
import { isPushServiceUrl } from "./schemas";
import { buildPayload, type AlertKind, type DueAlertGroup, type PushEndpoint, type PushPayload } from "./message";

export type PushSender = (endpoint: PushEndpoint, payload: PushPayload) => Promise<"sent" | "gone" | "failed">;

interface ClaimRow {
  o_user_id: string; o_work_id: string; o_work_name: string; o_kind: string;
  o_count: number; o_total_cents: number; o_endpoints: PushEndpoint[] | null; o_days_before: number;
}

const ALERT_KINDS: ReadonlySet<string> = new Set<AlertKind>(["antes", "hoje", "vencida"]);
const isAlertKind = (kind: string): kind is AlertKind => ALERT_KINDS.has(kind);

export async function runDueAlerts(db: Db, secret: string, send: PushSender) {
  const claimed = await db.rpc("claim_due_alerts", { p_secret: secret });
  if (claimed.error) throw new Error(`claim_due_alerts: ${claimed.error.code}`);
  const rows = (claimed.data ?? []) as unknown as ClaimRow[];
  const stats = { groups: rows.length, sent: 0, gone: 0, failed: 0 };
  const dead = new Set<string>();
  for (const row of rows) {
    // the RPC types o_kind as text: an unknown kind would build a wrong message, so it is skipped
    if (!isAlertKind(row.o_kind)) {
      logActionError("cron/vencimentos unknown kind", { code: row.o_kind });
      continue;
    }
    const group: DueAlertGroup = {
      userId: row.o_user_id, workId: row.o_work_id, workName: row.o_work_name,
      kind: row.o_kind, count: row.o_count, totalCents: Number(row.o_total_cents),
      daysBefore: row.o_days_before, endpoints: row.o_endpoints ?? [],
    };
    const payload = buildPayload(group);
    for (const endpoint of group.endpoints) {
      // rows can be inserted straight through PostgREST, bypassing the action's schema: never POST to an unknown host
      if (!isPushServiceUrl(endpoint.endpoint)) {
        stats.failed += 1;
        continue;
      }
      const outcome = await send(endpoint, payload);
      if (outcome === "gone") dead.add(endpoint.endpoint);
      stats[outcome === "sent" ? "sent" : outcome === "gone" ? "gone" : "failed"] += 1;
    }
  }
  if (dead.size) {
    const dropped = await db.rpc("drop_dead_subscriptions", { p_secret: secret, p_endpoints: [...dead] });
    if (dropped.error) logActionError("cron/vencimentos drop_dead_subscriptions", dropped.error);
  }
  return stats;
}
