import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge, EmptyState, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL, formatDateBR, todayISO } from "@/lib/format";
import { paymentBadge } from "@/modules/dashboard/payables";
import { MarkPaidButton } from "@/modules/expenses/mark-paid-button";
import { loadWorkData } from "@/modules/works/queries";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const SITUATIONS = { pagas: "Pagas", "a-pagar": "A pagar" } as const;
type Situation = keyof typeof SITUATIONS;

function monthRange(month: string) {
  const [year, m] = month.split("-").map(Number);
  const next = m === 12 ? `${year + 1}-01-01` : `${year}-${String(m + 1).padStart(2, "0")}-01`;
  return { from: `${month}-01`, to: next };
}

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
  const situation: Situation | "" = situacao === "pagas" || situacao === "a-pagar" ? situacao : "";
  const today = todayISO();

  const { work, role, data: [expensesResult, categoriesResult] } = await loadWorkData(workId, (db) => {
    let query = db
      .from("expenses")
      .select("id, occurred_on, amount_cents, description, counterparty, category_id, paid, due_on")
      .eq("work_id", workId)
      .limit(500);
    if (month) {
      const range = monthRange(month);
      query = query.gte("occurred_on", range.from).lt("occurred_on", range.to);
    }
    if (categoria) query = query.eq("category_id", categoria);
    if (situation) query = query.eq("paid", situation === "pagas");
    // a pagar: most urgent first; .order() calls stack, so the first one is the primary sort
    if (situation === "a-pagar") query = query.order("due_on", { ascending: true, nullsFirst: false });
    query = query.order("occurred_on", { ascending: false }).order("created_at", { ascending: false });

    return Promise.all([
      query,
      db.from("categories").select("id, name").eq("work_id", workId).order("position"),
    ]);
  });
  const canEdit = role === "owner";
  const expenses = expensesResult.data ?? [];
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
        {canEdit ? (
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
          <select className="w-full min-w-0" defaultValue={categoria ?? ""} name="categoria">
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
          {month || categoria || situation ? <Link className="ui-button ui-button-quiet flex-1 sm:flex-none" href={`/obras/${work.id}/despesas`}>Limpar</Link> : null}
        </div>
      </form>

      <p className="text-sm text-[var(--muted)]">
        {expenses.length} {expenses.length === 1 ? "despesa" : "despesas"} · Total: <strong><NumericText>{formatBRL(total)}</NumericText></strong>
      </p>

      {expenses.length ? (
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
                    <Link className="font-semibold text-[var(--action)]" href={`/obras/${work.id}/despesas/${e.id}`}>{e.description}</Link>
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
