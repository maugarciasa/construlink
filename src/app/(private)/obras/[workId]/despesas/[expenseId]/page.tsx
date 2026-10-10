import { notFound } from "next/navigation";
import { centsToInput, formatBRL, formatDateBR } from "@/lib/format";
import { ExpenseForm } from "@/modules/expenses/expense-form";
import { listReceipts } from "@/modules/expenses/receipts";
import { listCounterparties } from "@/modules/expenses/service";
import { canLaunchExpense } from "@/modules/sharing/access";
import { loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Despesa" };

export default async function EditExpensePage({ params }: { params: Promise<{ workId: string; expenseId: string }> }) {
  const { workId, expenseId } = await params;
  const { work, role, data: [expense, categories, counterparties, receipts] } = await loadWorkData(workId, (db) => Promise.all([
    db.from("expenses").select("*").eq("id", expenseId).eq("work_id", workId).maybeSingle(),
    db.from("categories").select("id, name, kind").eq("work_id", workId).order("position"),
    listCounterparties(db, workId),
    listReceipts(db, expenseId),
  ]));
  if (!expense.data) notFound();
  const e = expense.data;
  const receiptError = receipts.failed ? (
    <p className="field-error" role="alert">Não foi possível carregar as notas. Tente novamente.</p>
  ) : null;

  if (!canLaunchExpense(role)) {
    const category = (categories.data ?? []).find((c) => c.id === e.category_id)?.name ?? "";
    const rows: [string, string][] = [
      ["Valor", formatBRL(e.amount_cents)],
      ["Data", formatDateBR(e.occurred_on)],
      ["Categoria", category],
      ["Fornecedor", e.counterparty ?? ""],
      ["Situação", e.paid ? "Paga" : e.due_on ? `A pagar · vence ${formatDateBR(e.due_on)}` : "A pagar"],
      ["Parcela", e.installment_number && e.installment_count ? `${e.installment_number} de ${e.installment_count}` : ""],
      ["Observações", e.notes ?? ""],
    ];
    return (
      <div className="grid max-w-2xl gap-6">
        <div>
          <p className="ui-page-eyebrow">{work.name}</p>
          <h1 className="ui-page-title break-words">{e.description}</h1>
          <p className="ui-page-description">Somente leitura.</p>
        </div>
        {receiptError}
        <dl className="grid gap-3">
          {rows.filter(([, value]) => value).map(([label, value]) => (
            <div className="grid gap-0.5" key={label}>
              <dt className="text-sm text-[var(--muted)]">{label}</dt>
              <dd className="break-words text-base font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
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

  return (
    <div className="grid max-w-2xl gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Editar despesa</h1>
      </div>
      {receiptError}
      <ExpenseForm
        canDelete={role === "owner"}
        categories={categories.data ?? []}
        counterparties={counterparties}
        values={{
          id: e.id,
          categoryId: e.category_id,
          amount: centsToInput(e.amount_cents),
          counterparty: e.counterparty ?? "",
          description: e.description,
          notes: e.notes ?? "",
          occurredOn: e.occurred_on,
          paid: e.paid,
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
