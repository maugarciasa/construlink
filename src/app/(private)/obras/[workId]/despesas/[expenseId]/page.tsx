import { notFound } from "next/navigation";
import { centsToInput } from "@/lib/format";
import { ExpenseForm } from "@/modules/expenses/expense-form";
import { listReceipts } from "@/modules/expenses/receipts";
import { listCounterparties } from "@/modules/expenses/service";
import { loadWork } from "@/modules/works/queries";

export default async function EditExpensePage({ params }: { params: Promise<{ workId: string; expenseId: string }> }) {
  const { workId, expenseId } = await params;
  const { db, work } = await loadWork(workId);
  const [expense, categories, counterparties] = await Promise.all([
    db.from("expenses").select("*").eq("id", expenseId).eq("work_id", work.id).maybeSingle(),
    db.from("categories").select("id, name, kind").eq("work_id", work.id).order("position"),
    listCounterparties(db, work.id),
  ]);
  if (!expense.data) notFound();
  const receipts = await listReceipts(db, expenseId);
  const e = expense.data;

  return (
    <div className="grid max-w-2xl gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Editar despesa</h1>
      </div>
      <ExpenseForm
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
        receipts={receipts}
        workId={work.id}
      />
    </div>
  );
}
