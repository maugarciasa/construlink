import Link from "next/link";
import { Plus } from "lucide-react";
import { Card, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL, formatMonthBR } from "@/lib/format";
import { monthSeries } from "@/modules/expenses/totals";
import { loadWorkData } from "@/modules/works/queries";
import { WorkSettings } from "@/modules/works/work-settings";

export default async function WorkSummaryPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, data: [categoriesResult, monthsResult] } = await loadWorkData(workId, (db) => Promise.all([
    db.from("work_category_totals").select("category_id, name, spent_cents, planned_cents, position").eq("work_id", workId).order("position"),
    db.from("work_month_totals").select("month, spent_cents").eq("work_id", workId),
  ]));
  const categories = categoriesResult.data ?? [];
  const months = monthSeries(
    (monthsResult.data ?? []).flatMap((row) => (row.month ? [{ month: row.month, spent_cents: row.spent_cents ?? 0 }] : [])),
    new Date(),
  );
  const total = (monthsResult.data ?? []).reduce((sum, row) => sum + (row.spent_cents ?? 0), 0);
  const currentMonth = months[months.length - 1].spentCents;
  const maxMonth = Math.max(1, ...months.map((m) => m.spentCents));

  return (
    <div className="grid gap-6">
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">Resumo</p>
          <h1 className="ui-page-title">{work.name}</h1>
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

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <p className="text-sm text-[var(--muted)]">Gasto total</p>
          <p className="text-2xl font-extrabold"><NumericText>{formatBRL(total)}</NumericText></p>
        </Card>
        <Card>
          <p className="text-sm text-[var(--muted)]">Gasto neste mês</p>
          <p className="text-2xl font-extrabold"><NumericText>{formatBRL(currentMonth)}</NumericText></p>
        </Card>
      </div>

      <Table caption="Previsto e gasto por categoria" className="data-table-stack">
        <TableHead>
          <TableRow>
            <TableHeader>Categoria</TableHeader>
            <TableHeader numeric>Previsto</TableHeader>
            <TableHeader numeric>Gasto</TableHeader>
            <TableHeader>Progresso</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {categories.map((category) => {
            const planned = category.planned_cents ?? 0;
            const spent = category.spent_cents ?? 0;
            const percent = planned > 0 ? Math.min(100, Math.round((spent / planned) * 100)) : 0;
            const over = planned > 0 && spent > planned;
            return (
              <TableRow key={category.category_id}>
                <TableCell label="Categoria">{category.name}</TableCell>
                <TableCell label="Previsto" numeric>{formatBRL(planned)}</TableCell>
                <TableCell label="Gasto" numeric>{formatBRL(spent)}</TableCell>
                <TableCell label="Progresso" wide>
                  {planned > 0 ? (
                    <progress aria-label={`${category.name}: ${percent}% do previsto`} className={over ? "text-[var(--danger)]" : undefined} max={100} value={percent} />
                  ) : (
                    <span className="text-xs text-[var(--muted)]">Sem previsão</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <Table caption="Gasto por mês, últimos 12 meses" className="data-table-stack">
        <TableHead>
          <TableRow>
            <TableHeader>Mês</TableHeader>
            <TableHeader numeric>Gasto</TableHeader>
            <TableHeader>Proporção</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {[...months].reverse().map((m) => (
            <TableRow key={m.month}>
              <TableCell label="Mês">{formatMonthBR(m.month)}</TableCell>
              <TableCell label="Gasto" numeric>{formatBRL(m.spentCents)}</TableCell>
              <TableCell label="Proporção">
                <progress aria-label={`Gasto em ${formatMonthBR(m.month)}`} max={maxMonth} value={m.spentCents} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <WorkSettings archived={work.status === "archived"} name={work.name} workId={work.id} />
    </div>
  );
}
