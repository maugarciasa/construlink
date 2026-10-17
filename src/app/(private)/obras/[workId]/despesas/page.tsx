import Form from "next/form";
import Link from "next/link";
import { z } from "zod";
import { Plus } from "lucide-react";
import { Badge, EmptyState, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { MONTH_PATTERN } from "@/lib/dates";
import { formatBRL, formatDateBR, todayISO } from "@/lib/format";
import { paymentBadge } from "@/modules/dashboard/payables";
import { MarkPaidButton } from "@/modules/expenses/mark-paid-button";
import { listExpenses } from "@/modules/expenses/service";
import { SITUATIONS } from "@/modules/reports/build-report";
import { canLaunchExpense } from "@/modules/sharing/access";
import { listCategories, loadWorkData } from "@/modules/works/queries";

type Situation = keyof typeof SITUATIONS;
// ponytail: the page still reads every matching row (light columns) for the count and total; only rendering is paged.
// Move the sum to SQL if a single work ever reaches ~10k expenses.
const PAGE_SIZE = 50;

export const metadata = { title: "Despesas" };

export default async function ExpensesPage({
  params,
  searchParams,
}: {
  params: Promise<{ workId: string }>;
  searchParams: Promise<{ mes?: string; categoria?: string; situacao?: string; pagina?: string }>;
}) {
  const { workId } = await params;
  const { mes, categoria, situacao, pagina } = await searchParams;
  const month = mes && MONTH_PATTERN.test(mes) ? mes : "";
  const categoryId = z.uuid().safeParse(categoria).success ? categoria : undefined;
  const situation: Situation | "" = situacao === "pagas" || situacao === "a-pagar" ? situacao : "";
  const today = todayISO();

  const { work, role, data: [loadedExpenses, categoriesResult] } = await loadWorkData(workId, (db) =>
    Promise.all([
      listExpenses(db, workId, { month, categoryId, situation: situation || undefined }),
      listCategories(db, workId),
    ]),
  );
  const canEdit = role === "owner"; // marcar como paga
  const canLaunch = canLaunchExpense(role);
  const expenses = loadedExpenses ?? [];
  const loadFailed = loadedExpenses === null;
  const categories = categoriesResult.data ?? [];
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const total = expenses.reduce((sum, e) => sum + e.amount_cents, 0);
  const newHref = `/obras/${work.id}/despesas/nova`;
  const filtered = Boolean(month || categoryId || situation);
  const pageCount = Math.max(1, Math.ceil(expenses.length / PAGE_SIZE));
  const requested = Number.parseInt(pagina ?? "1", 10);
  const page = Math.min(Math.max(1, Number.isFinite(requested) ? requested : 1), pageCount);
  const visible = expenses.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function pageHref(target: number) {
    const query = new URLSearchParams();
    if (month) query.set("mes", month);
    if (categoryId) query.set("categoria", categoryId);
    if (situation) query.set("situacao", situation);
    if (target > 1) query.set("pagina", String(target));
    const text = query.toString();
    return text ? `/obras/${work.id}/despesas?${text}` : `/obras/${work.id}/despesas`;
  }

  return (
    <div className="grid gap-6">
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">{work.name}</p>
          <h1 className="ui-page-title">Despesas</h1>
        </div>
        {canLaunch && work.status === "active" ? (
          <div className="ui-page-actions desktop-only">
            <Link className="ui-button ui-button-primary" href={newHref}>
              <Plus aria-hidden="true" size={18} />
              <span>Nova despesa</span>
            </Link>
          </div>
        ) : null}
      </div>

      <Form action={`/obras/${work.id}/despesas`} className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end" key={`${month}|${categoryId ?? ""}|${situation}`}>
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
        {/* Sem filtro ativo, Situação e Filtrar dividem a linha: menos rolagem no celular. */}
        <label className={`${filtered ? "col-span-2" : ""} grid min-w-0 gap-1.5 text-sm font-semibold sm:col-span-1`}>
          Situação
          <select className="w-full min-w-0" defaultValue={situation} name="situacao">
            <option value="">Todas</option>
            {Object.entries(SITUATIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <div className={`${filtered ? "col-span-2" : ""} flex items-end gap-3`}>
          <button className="ui-button ui-button-secondary flex-1 sm:flex-none" type="submit">Filtrar</button>
          {filtered ? <Link className="ui-button ui-button-quiet flex-1 sm:flex-none" href={`/obras/${work.id}/despesas`}>Limpar</Link> : null}
        </div>
      </Form>

      <p className="text-sm text-[var(--muted)]" hidden={loadFailed}>
        {expenses.length} {expenses.length === 1 ? "despesa" : "despesas"}{role === "launcher" ? null : <> · Total: <strong><NumericText>{formatBRL(total)}</NumericText></strong></>}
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
            {visible.map((e) => {
              const badge = paymentBadge(e.paid, e.due_on, today, e.paid_cents);
              return (
                <TableRow key={e.id}>
                  <TableCell label="Data">{formatDateBR(e.occurred_on)}</TableCell>
                  <TableCell label="Descrição">
                    <Link className="inline-flex min-h-[44px] items-center font-semibold text-[var(--accent)]" href={`/obras/${work.id}/despesas/${e.id}`}>{e.description}</Link>
                  </TableCell>
                  <TableCell label="Categoria">{categoryName.get(e.category_id) ?? ""}</TableCell>
                  <TableCell label="Fornecedor">{e.counterparty ?? ""}</TableCell>
                  <TableCell label="Valor" numeric>{formatBRL(e.amount_cents)}</TableCell>
                  <TableCell label="Situação">
                    {badge ? (
                      <div className="expense-payment">
                        <Badge className="payment-badge" variant={badge.variant}>{badge.label}</Badge>
                        {e.partial ? (
                          <p className="text-sm text-[var(--muted)]">
                            Pago <NumericText>{formatBRL(e.paid_cents)}</NumericText> · Saldo <NumericText>{formatBRL(e.amount_cents - e.paid_cents)}</NumericText>
                          </p>
                        ) : null}
                        {canEdit && work.status === "active" && e.partial && e.amount_cents > e.paid_cents ? (
                          <Link aria-label={`Registrar pagamento: ${e.description}`} className="ui-button ui-button-secondary relative z-10" href={`/obras/${work.id}/despesas/${e.id}#pagamento-form`}>Registrar pagamento</Link>
                        ) : canEdit && work.status === "active" ? (
                          <MarkPaidButton description={e.description} expenseId={e.id} workId={work.id} />
                        ) : null}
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
          action={
            filtered ? (
              <Link className="ui-button ui-button-secondary" href={`/obras/${work.id}/despesas`}>Limpar filtro</Link>
            ) : canLaunch && work.status === "active" ? (
              <Link className="ui-button ui-button-primary" href={newHref}>Lançar despesa</Link>
            ) : undefined
          }
          description={
            filtered
              ? "Nenhuma despesa encontrada para este filtro."
              : work.status === "archived"
                ? "Esta obra está arquivada e não possui despesas registradas."
                : "Nenhuma despesa registrada nesta obra ainda."
          }
          title="Sem despesas"
        />
      )}

      {pageCount > 1 ? (
        <nav aria-label="Paginação" className="flex items-center justify-between gap-3">
          {page > 1 ? <Link className="ui-button ui-button-secondary" href={pageHref(page - 1)}>Anterior</Link> : <span />}
          <span className="text-sm text-[var(--muted)]">Página {page} de {pageCount}</span>
          {page < pageCount ? <Link className="ui-button ui-button-secondary" href={pageHref(page + 1)}>Próxima</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
