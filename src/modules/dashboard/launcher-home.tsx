import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge, EmptyState, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL, formatDateBR } from "@/lib/format";
import { inviteAcceptedNotice } from "@/modules/sharing/invite";
import type { Db } from "@/modules/shared/result";

/** Início do lançador: sem totais nem orçamento, só o botão de lançar e as últimas despesas dele (a RLS já limita às dele). */
export async function LauncherHome({ db, work, accepted }: {
  db: Db;
  work: { id: string; name: string; status: string };
  accepted?: boolean;
}) {
  const { data, error } = await db
    .from("expenses")
    .select("id, occurred_on, description, amount_cents")
    .eq("work_id", work.id)
    .order("occurred_on", { ascending: false })
    .limit(30);
  const rows = data ?? [];

  return (
    <div className="grid gap-6">
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">Resumo</p>
          <h1 className="ui-page-title">{work.name}</h1>
          <p className="mt-2"><Badge variant="info">Você lança despesas nesta obra</Badge></p>
        </div>
        {work.status === "active" ? (
          <div className="ui-page-actions">
            <Link className="ui-button ui-button-primary" href={`/obras/${work.id}/despesas/nova`}>
              <Plus aria-hidden="true" size={18} />
              <span>Nova despesa</span>
            </Link>
          </div>
        ) : null}
      </div>

      {accepted ? (
        <p className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 text-sm font-medium" role="status">{inviteAcceptedNotice("launcher")}</p>
      ) : null}

      {error ? (
        <p className="field-error" role="alert">Não foi possível carregar suas despesas. Recarregue a página.</p>
      ) : rows.length ? (
        <Table caption="Suas últimas despesas" className="data-table-stack">
          <TableHead>
            <TableRow>
              <TableHeader>Data</TableHeader>
              <TableHeader>Descrição</TableHeader>
              <TableHeader numeric>Valor</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell label="Data">{formatDateBR(row.occurred_on)}</TableCell>
                <TableCell label="Descrição">
                  <Link className="inline-flex min-h-[44px] items-center font-semibold text-[var(--accent)]" href={`/obras/${work.id}/despesas/${row.id}`}>{row.description}</Link>
                </TableCell>
                <TableCell label="Valor" numeric><NumericText>{formatBRL(row.amount_cents)}</NumericText></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyState description="As despesas que você lançar aparecem aqui." title="Nenhuma despesa lançada" />
      )}
    </div>
  );
}
