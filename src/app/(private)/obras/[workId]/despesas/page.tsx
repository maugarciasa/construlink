import Link from "next/link";
import { z } from "zod";
import { Plus } from "lucide-react";
import { Badge, EmptyState, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL, formatDateBR, todayISO } from "@/lib/format";
import { paymentBadge } from "@/modules/dashboard/payables";
import { MarkPaidButton } from "@/modules/expenses/mark-paid-button";
import { listExpenses } from "@/modules/expenses/service";
import { loadWorkData } from "@/modules/works/queries";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const SITUATIONS = { pagas: "Pagas", "a-pagar": "A pagar" } as const;
type Situation = keyof typeof SITUATIONS;

export const metadata = { title: "Despesas" };

export default async function ExpensesPage({
  params,
  searchParams,
}: {
  params: Promise<{ workId: string }>;
  searchParams: Promise<{ mes?: string; categoria?: string; situacao?: string }>;
}) {
  const { workId } = await params;
  const { mes, categoria, situacao } = await searchParams;
  const month = mes && MONTH.test(mes) ? mes : "";
  const categoryId = z.uuid().safeParse(categoria).success ? categoria : undefined;
  const situation: Situation | "" = situacao === "pagas" || situacao === "a-pagar" ? situacao : "";
  const today = todayISO();

  const { work, role, data: [loadedExpenses, categoriesResult] } = await loadWorkData(workId, (db) =>
    Promise.all([
      listExpenses(db, workId, { month, categoryId, situation: situation || undefined }),
      db.from("categories").select("id, name").eq("work_id", workId).order("position"),
    ]),
  );
  const canEdit = role === "owner";
  const expenses = loadedExpenses ?? [];
  const loadFailed = loadedExpenses === null;
  const categories = categoriesResult.data ?? [];
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const total = expenses.reduce((sum, e) => sum + e.amount_cents, 0);
  const newHref = `/obras/${work.id}/despesas/nova`;

  return (
    <div className="grid gap-6">
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">{work.name}</p>
          <h1 className="ui-page-title">Despesas</h1>
        </div>
        {canEdit && work.status === "active" ? (
          <div className="ui-page-actions">
            <Link className="ui-button ui-button-primary" href={newHref}>
              <Plus aria-hidden="true" size={18} />
              <span>Nova despesa</span>
            </Link>
          </div>
        ) : null}
      </div>

      <form className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end" method="get">
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          Mês
          <input className="ui-input w-full min-w-0" defaultValue={month} name="mes" type="month" />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">
          Categoria
          <select className="w-full min-w-0" defaultValue={categoryId ?? ""} name="categoria">
            <option value="">Todas</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="col-span-2 grid min-w-0 gap-1.5 text-sm font-semibold sm:col-span-1">
          Situação
          <select className="w-full min-w-0" defaultValue={situation} name="situacao">
            <option value="">Todas</option>
            {Object.entries(SITUATIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <div className="col-span-2 flex gap-3">
          <button className="ui-button ui-button-secondary flex-1 sm:flex-none" type="submit">Filtrar</button>
          {month || categoryId || situation ? <Link className="ui-button ui-button-quiet flex-1 sm:flex-none" href={`/obras/${work.id}/despesas`}>Limpar</Link> : null}
        </div>
      </form>

      <p className="text-sm text-[var(--muted)]" hidden={loadFailed}>
        {expenses.length} {expenses.length === 1 ? "despesa" : "despesas"} · Total: <strong><NumericText>{formatBRL(total)}</NumericText></strong>
      </p>

      {loadFailed ? (
        <p className="field-error" role="alert">Não foi possível carregar as despesas. Recarregue a página.</p>
      ) : expenses.length ? (
        <Table caption="Despesas da obra" className="data-table-expenses">
          <TableHead>
            <TableRow>
              <TableHeader>Data</TableHeader>
              <TableHeader>Descrição</TableHeader>
              <TableHeader>Categoria</TableHeader>
              <TableHeader>Fornecedor</TableHeader>
              <TableHeader numeric>Valor</TableHeader>
              <TableHeader>Situação</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {expenses.map((e) => {
              const badge = paymentBadge(e.paid, e.due_on, today);
              return (
                <TableRow key={e.id}>
                  <TableCell label="Data">{formatDateBR(e.occurred_on)}</TableCell>
                  <TableCell label="Descrição">
                    <Link className="inline-flex min-h-[44px] items-center font-semibold text-[var(--action)]" href={`/obras/${work.id}/despesas/${e.id}`}>{e.description}</Link>
                  </TableCell>
                  <TableCell label="Categoria">{categoryName.get(e.category_id) ?? ""}</TableCell>
                  <TableCell label="Fornecedor">{e.counterparty ?? ""}</TableCell>
                  <TableCell label="Valor" numeric>{formatBRL(e.amount_cents)}</TableCell>
                  <TableCell label="Situação">
                    {badge ? (
                      <div className="expense-payment">
                        <Badge className="payment-badge" variant={badge.variant}>{badge.label}</Badge>
                        {canEdit && work.status === "active" ? <MarkPaidButton description={e.description} expenseId={e.id} workId={work.id} /> : null}
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : (
        <EmptyState
          action={canEdit ? <Link className="ui-button ui-button-primary" href={newHref}>Lançar despesa</Link> : undefined}
          description="Nenhuma despesa encontrada para este filtro."
          title="Sem despesas"
        />
      )}
    </div>
  );
}
