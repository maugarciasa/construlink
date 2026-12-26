import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil } from "lucide-react";
import { z } from "zod";
import { LoadError, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { centsToInput, formatBRL, formatDateBR, todayISO } from "@/lib/format";
import { paymentBadge } from "@/modules/dashboard/payables";
import { ExpenseForm } from "@/modules/expenses/expense-form";
import { MarkPaidButton } from "@/modules/expenses/mark-paid-button";
import { PaymentForm } from "@/modules/expenses/payment-form";
import { PaymentPanel } from "@/modules/expenses/payment-panel";
import { paymentSituation, SITUATION_LABEL } from "@/modules/expenses/payment-status";
import { formatQuantityBR } from "@/modules/expenses/products";
import { listReceipts } from "@/modules/expenses/receipts";
import { getExpense, listCounterparties, listExpenseItems, listRecentCounterparties, listWorkProducts } from "@/modules/expenses/service";
import { listPayments } from "@/modules/expenses/payments";
import { canLaunchExpense, canSeeMoney } from "@/modules/sharing/access";
import { listCategories, loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Despesa" };

export default async function ExpensePage({
  params,
  searchParams,
}: {
  params: Promise<{ workId: string; expenseId: string }>;
  searchParams: Promise<{ corrigir?: string; editar?: string }>;
}) {
  const { workId, expenseId } = await params;
  const { corrigir, editar } = await searchParams;
  const correctingParsed = z.uuid().safeParse(corrigir);
  const correctingId = correctingParsed.success ? correctingParsed.data : undefined;
  const { work, role, data: [expense, categories, counterparties, receipts, payments, items, products = [], recentCounterparties = []] } = await loadWorkData(workId, (db) => Promise.all([
    getExpense(db, workId, expenseId),
    listCategories(db, workId),
    listCounterparties(db, workId),
    listReceipts(db, expenseId),
    listPayments(db, expenseId),
    listExpenseItems(db, workId, expenseId),
    listWorkProducts(db, workId, true),
    listRecentCounterparties(db, workId),
  ]));
  if (!expense.data) notFound();
  const e = expense.data;
  const receiptError = receipts.failed ? (
    <LoadError>Não foi possível carregar as notas.</LoadError>
  ) : null;
  // Histórico só para quem vê valores (o lançador não vê); null em qualquer outro caso.
  const history = canSeeMoney(role) ? payments : null;
  // Falha ao ler o histórico de despesa parcial: avisa e não libera excluir (pode haver pagamentos).
  const historyFailed = canSeeMoney(role) && e.partial && payments === null;
  const historyError = historyFailed ? (
    <LoadError>Não foi possível carregar o histórico de pagamentos.</LoadError>
  ) : null;
  const paymentSummary = { id: e.id, amount_cents: e.amount_cents, paid_cents: e.paid_cents };

  // Lançador não mexe em despesa que o dono já pagou: abre só leitura.
  const lockedForLauncher = role === "launcher" && (e.paid || e.paid_cents > 0);
  const canEdit = canLaunchExpense(role) && !lockedForLauncher && work.status === "active";
  const canManage = role === "owner" && work.status === "active";
  // Abre em leitura; "Editar" leva ao formulário (?editar=1). Pagamentos se registram na leitura.
  if (!canEdit || editar !== "1") {
    const remaining = e.amount_cents - e.paid_cents;
    const correcting = history?.find((p) => p.id === correctingId && p.reversed_at === null);
    const category = (categories.data ?? []).find((c) => c.id === e.category_id)?.name ?? "";
    const overdue = paymentBadge(e.paid, e.due_on, todayISO())?.variant === "danger";
    const due = e.due_on ? `${overdue ? "Vencida · venceu" : "A pagar · vence"} ${formatDateBR(e.due_on)}` : "A pagar";
    const partialSituation = e.partial ? `${SITUATION_LABEL[paymentSituation(e.amount_cents, e.paid_cents)]} · ${formatBRL(e.paid_cents)} pagos de ${formatBRL(e.amount_cents)}${overdue ? ` · venceu ${formatDateBR(e.due_on ?? "")}` : ""}` : null;
    const rows: [string, string][] = [
      ["Valor", formatBRL(e.amount_cents)],
      ["Data", formatDateBR(e.occurred_on)],
      ["Categoria", category],
      ["Fornecedor", e.counterparty ?? ""],
      ["Situação", partialSituation ?? (e.paid ? "Paga" : due)],
      ["Parcela", e.installment_number && e.installment_count ? `${e.installment_number} de ${e.installment_count}` : ""],
      ["Observações", e.notes ?? ""],
    ];
    return (
      <div className="grid max-w-2xl gap-6">
        <div className="expense-page-head expense-read-head flex flex-col max-lg:flex-row max-lg:items-center max-lg:gap-1">
          <Link className="ui-page-back inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] transition-colors mb-0.5 max-lg:mb-0 max-lg:-ml-3 max-lg:min-w-11 max-lg:justify-center" href={`/obras/${work.id}/despesas`}>
            <ArrowLeft aria-hidden="true" className="max-lg:size-5" size={14} />
            <span className="max-lg:sr-only">Voltar para despesas</span>
          </Link>
          <div className="min-w-0">
            <p className="ui-page-eyebrow max-lg:hidden">{work.name}</p>
            <h1 className="ui-page-title text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] break-words">{e.description}</h1>
          </div>
          {canEdit ? (
            <Link className="ui-button ui-button-secondary shrink-0 max-lg:ml-auto lg:mt-2 lg:self-start" href={`/obras/${work.id}/despesas/${e.id}?editar=1`}>
              <Pencil aria-hidden="true" size={16} />
              <span>Editar</span>
            </Link>
          ) : null}
        </div>
        {canEdit ? null : (
          <p className="ui-page-description">
            {lockedForLauncher ? "Somente leitura: o dono já registrou o pagamento." : work.status === "archived" ? "Somente leitura: a obra está arquivada." : "Somente leitura."}
          </p>
        )}
        {receiptError}
        {historyError}
        <dl className="grid gap-3">
          {rows.filter(([, value]) => value).map(([label, value]) => (
            <div className="grid gap-0.5" key={label}>
              <dt className="text-sm text-[var(--muted)]">{label}</dt>
              <dd className="break-words text-base font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        {canManage && !e.paid && !e.partial ? <MarkPaidButton description={e.description} expenseId={e.id} workId={work.id} /> : null}
        {items === null ? (
          <LoadError>Não foi possível carregar os produtos.</LoadError>
        ) : items.length > 0 ? (
          <div className="grid gap-2">
            <h2 className="text-base font-bold text-[var(--text)]">Produtos detalhados</h2>
            <Table caption="Produtos da despesa" className="data-table-stack">
              <TableHead>
                <TableRow>
                  <TableHeader>Produto</TableHeader>
                  <TableHeader numeric>Qtd</TableHeader>
                  <TableHeader numeric>Unitário</TableHeader>
                  <TableHeader numeric>Total</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {items.map((item, idx) => (
                  <TableRow key={`${item.productId}-${idx}`}>
                    <TableCell label="Produto" wide>
                      {canSeeMoney(role) ? (
                        <Link className="font-semibold text-[var(--accent)] hover:underline" href={`/obras/${work.id}/despesas?produto=${item.productId}`}>
                          {item.productName}
                        </Link>
                      ) : (
                        <span className="font-semibold">{item.productName}</span>
                      )}
                    </TableCell>
                    <TableCell label="Qtd" numeric>
                      <NumericText>{formatQuantityBR(item.quantity)} {item.unit}</NumericText>
                    </TableCell>
                    <TableCell label="Unitário" numeric>
                      <NumericText>{formatBRL(item.unitPriceCents)}</NumericText>
                    </TableCell>
                    <TableCell label="Total" numeric>
                      <NumericText className="font-bold">{formatBRL(item.totalCents)}</NumericText>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : null}
        {e.partial ? <PaymentPanel canManage={canManage} correctingId={canManage ? correcting?.id : undefined} expense={paymentSummary} payments={history} workId={work.id} /> : null}
        {e.partial && canManage && (remaining > 0 || correcting) ? (
          <PaymentForm correcting={correcting} expenseId={e.id} remainingCents={remaining} today={todayISO()} workId={work.id} />
        ) : null}
        {receipts.items.length ? (
          <ul className="grid gap-2 text-base">
            {receipts.items.map((receipt, index) => (
              <li className="flex min-h-11 items-center" key={receipt.id}>
                <a className="font-semibold text-[var(--accent)]" href={receipt.url} rel="noreferrer" target="_blank">Ver nota {index + 1}</a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }

  const safeProducts = canSeeMoney(role)
    ? products
    : products.map((p) => ({ id: p.id, name: p.name, defaultUnit: p.defaultUnit, defaultCategoryId: p.defaultCategoryId }));

  return (
    <div className="grid max-w-2xl gap-6">
      <div className="expense-page-head flex flex-col max-lg:flex-row max-lg:items-center max-lg:gap-1">
        <Link className="ui-page-back inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] transition-colors mb-0.5 max-lg:mb-0 max-lg:-ml-3 max-lg:min-w-11 max-lg:justify-center" href={`/obras/${work.id}/despesas/${e.id}`}>
          <ArrowLeft aria-hidden="true" className="max-lg:size-5" size={14} />
          <span className="max-lg:sr-only">Voltar para a despesa</span>
        </Link>
        <div className="min-w-0">
          <p className="ui-page-eyebrow truncate">{work.name}</p>
          <h1 className="ui-page-title text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)] break-words">Editar despesa</h1>
        </div>
      </div>
      {receiptError}
      {historyError}
      <ExpenseForm
        canDelete={role === "owner" && !(payments?.length) && !historyFailed}
        canMarkPaid={role === "owner"}
        initialItems={items}
        products={safeProducts}
        categories={categories.data ?? []}
        counterparties={counterparties}
        recentCounterparties={recentCounterparties}
        values={{
          id: e.id,
          categoryId: e.category_id,
          amount: centsToInput(e.amount_cents),
          counterparty: e.counterparty ?? "",
          description: e.description,
          notes: e.notes ?? "",
          occurredOn: e.occurred_on,
          paid: e.paid,
          partial: e.partial,
          dueOn: e.due_on ?? "",
          installmentNumber: e.installment_number ?? undefined,
          installmentCount: e.installment_count ?? undefined,
        }}
        receipts={receipts.items}
        workId={work.id}
      />
    </div>
  );
}
