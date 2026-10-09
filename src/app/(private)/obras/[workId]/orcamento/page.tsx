import { notFound } from "next/navigation";
import { NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { centsToInput, formatBRL } from "@/lib/format";
import { BudgetAlert } from "@/modules/dashboard/budget-alert";
import { BudgetRow } from "@/modules/expenses/budget-row";
import { loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Orçamento" };

export default async function BudgetPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: { data } } = await loadWorkData(workId, (db) => db
    .from("work_category_totals")
    .select("category_id, name, spent_cents, planned_cents")
    .eq("work_id", workId)
    .order("position"),
  );
  if (role === "launcher") notFound();
  const canEdit = role === "owner";
  const rows = data ?? [];

  return (
    <div className="grid gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Orçamento</h1>
        <p className="ui-page-description">
          {canEdit ? "Informe o valor previsto de cada categoria. Salva ao sair do campo." : "Valor previsto e gasto de cada categoria."}
        </p>
      </div>
      <Table caption="Orçamento por categoria" className="data-table-stack">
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
