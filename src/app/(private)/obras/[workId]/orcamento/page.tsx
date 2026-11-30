import { notFound } from "next/navigation";
import { NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { centsToInput, formatBRL } from "@/lib/format";
import { BudgetAlert } from "@/modules/dashboard/budget-alert";
import { budgetPercent } from "@/modules/dashboard/budget-alerts";
import { BudgetRow } from "@/modules/expenses/budget-row";
import { listCategoryTotals, loadWorkData } from "@/modules/works/queries";
import styles from "./budget.module.css";

export const metadata = { title: "Orçamento" };

export default async function BudgetPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: { data } } = await loadWorkData(workId, (db) => listCategoryTotals(db, workId));
  if (role === "launcher") notFound();
  const canEdit = role === "owner" && work.status === "active";
  const rows = data ?? [];
  const plannedTotal = rows.reduce((acc, row) => acc + (row.planned_cents ?? 0), 0);
  const spentTotal = rows.reduce((acc, row) => acc + (row.spent_cents ?? 0), 0);
  const balance = plannedTotal - spentTotal;
  const over = plannedTotal > 0 && spentTotal > plannedTotal;
  const usage = plannedTotal > 0 ? budgetPercent(plannedTotal, spentTotal) : 0;

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="ui-page-title">Orçamento</h1>
        <p className="ui-page-description">
          {work.name} · {canEdit ? "Informe o valor previsto de cada categoria. Salva ao sair do campo." : "Valor previsto e gasto de cada categoria."}
        </p>
      </div>

      <section aria-labelledby="budget-overview-title" className={styles.overview}>
        <div className={styles.head}>
          <h2 id="budget-overview-title">Visão do orçamento</h2>
          <p className={styles.status} data-over={over || undefined}>
            {plannedTotal > 0
              ? over
                ? `${formatBRL(spentTotal - plannedTotal)} acima do previsto`
                : `${formatBRL(balance)} disponível`
              : "Sem valor previsto definido"}
          </p>
        </div>
        <dl className={styles.stats}>
          <div>
            <dt>Previsto</dt>
            <dd><NumericText>{formatBRL(plannedTotal)}</NumericText></dd>
          </div>
          <div>
            <dt>Gasto</dt>
            <dd><NumericText>{formatBRL(spentTotal)}</NumericText></dd>
          </div>
          <div>
            <dt>Saldo</dt>
            <dd data-over={over || undefined}><NumericText>{plannedTotal > 0 ? formatBRL(balance) : "—"}</NumericText></dd>
          </div>
        </dl>
        {plannedTotal > 0 ? (
          <div className={styles.progressBlock}>
            <progress
              aria-label={`${usage}% do orçamento previsto`}
              className="budget-progress"
              data-over={over || undefined}
              max={100}
              value={Math.max(0, Math.min(100, usage))}
            />
            <p className={styles.progressLabel}>{usage}% do previsto já gasto.</p>
          </div>
        ) : (
          <p className={styles.empty}>{canEdit ? "Defina os valores abaixo para acompanhar o saldo da obra." : "O responsável ainda não definiu valores previstos."}</p>
        )}
      </section>

      <Table caption="Orçamento por categoria" className="data-table-stack budget-table">
        <TableHead>
          <TableRow>
            <TableHeader>Categoria</TableHeader>
            <TableHeader>Previsto (R$)</TableHeader>
            <TableHeader numeric>Gasto</TableHeader>
            <TableHeader numeric>Diferença</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => {
            const planned = row.planned_cents ?? 0;
            const spent = row.spent_cents ?? 0;
            const diff = planned - spent;
            return (
              <TableRow key={row.category_id}>
                <TableCell label="Categoria">
                  <span className="category-name">
                    {row.name}
                    <BudgetAlert plannedCents={planned} spentCents={spent} />
                  </span>
                </TableCell>
                <TableCell label="Previsto (R$)" wide>
                  {canEdit ? (
                    <BudgetRow categoryId={row.category_id ?? ""} name={row.name ?? ""} planned={planned ? centsToInput(planned) : ""} workId={work.id} />
                  ) : (
                    <NumericText>{planned > 0 ? formatBRL(planned) : "—"}</NumericText>
                  )}
                </TableCell>
                <TableCell label="Gasto" numeric>{formatBRL(spent)}</TableCell>
                <TableCell label="Diferença" numeric>
                  <NumericText className={planned > 0 && diff < 0 ? "text-[var(--danger-text)]" : undefined}>{planned > 0 ? formatBRL(diff) : "—"}</NumericText>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
