import { redirect } from "next/navigation";
import { todayISO } from "@/lib/format";
import { ExpenseForm } from "@/modules/expenses/expense-form";
import { listCounterparties } from "@/modules/expenses/service";
import { canLaunchExpense } from "@/modules/sharing/access";
import { loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Nova despesa" };

export default async function NewExpensePage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: [categories, counterparties] } = await loadWorkData(workId, (db) => Promise.all([
    db.from("categories").select("id, name, kind").eq("work_id", workId).order("position"),
    listCounterparties(db, workId),
  ]));
  if (!canLaunchExpense(role) || work.status === "archived") redirect(`/obras/${work.id}/despesas`);

  return (
    <div className="grid max-w-2xl gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Nova despesa</h1>
      </div>
      <ExpenseForm
        categories={categories.data ?? []}
        counterparties={counterparties}
        values={{ amount: "", counterparty: "", description: "", notes: "", occurredOn: todayISO() }}
        workId={work.id}
      />
    </div>
  );
}
