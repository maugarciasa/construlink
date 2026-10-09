import { formatBRL } from "@/lib/format";

export type AlertKind = "antes" | "hoje" | "vencida";
export interface PushEndpoint { endpoint: string; p256dh: string; auth: string }
export interface DueAlertGroup {
  userId: string;
  workId: string;
  workName: string;
  kind: AlertKind;
  count: number;
  totalCents: number;
  daysBefore: number;
  endpoints: PushEndpoint[];
}
export interface PushPayload { title: string; body: string; url: string; tag: string }

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function title({ kind, count, daysBefore }: Pick<DueAlertGroup, "kind" | "count" | "daysBefore">) {
  if (kind === "hoje") return `${plural(count, "conta vence", "contas vencem")} hoje`;
  if (kind === "vencida") return plural(count, "conta vencida", "contas vencidas");
  return daysBefore === 1
    ? `${plural(count, "conta vence", "contas vencem")} amanhã`
    : `${plural(count, "conta vence", "contas vencem")} em ${daysBefore} dias`;
}

/** Texto curto e sem dado sensível: a notificação aparece na tela bloqueada. */
export function buildPayload(group: DueAlertGroup): PushPayload {
  return {
    title: title(group),
    body: `${group.workName} · ${formatBRL(group.totalCents)}`,
    url: `/obras/${group.workId}/despesas?situacao=a-pagar`,
    tag: `vencimento-${group.workId}-${group.kind}`,
  };
}
