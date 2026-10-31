import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { todayISO } from "@/lib/format";
import { ExpenseForm } from "@/modules/expenses/expense-form";
import { listCounterparties } from "@/modules/expenses/service";
import { canLaunchExpense } from "@/modules/sharing/access";
import { listCategories, loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Nova despesa" };

export default async function NewExpensePage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: [categories, counterparties] } = await loadWorkData(workId, (db) => Promise.all([
    listCategories(db, workId),
    listCounterparties(db, workId),
  ]));
  if (!canLaunchExpense(role) || work.status === "archived") redirect(`/obras/${work.id}/despesas`);

  return (
    <div className="grid max-w-2xl gap-3 max-lg:gap-1.5">
      <div className="expense-page-head flex flex-col max-lg:flex-row max-lg:items-center max-lg:justify-between max-lg:gap-2">
        <Link className="ui-page-back inline-flex min-h-11 max-lg:min-h-9 items-center gap-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] transition-colors mb-0.5 max-lg:mb-0" href={`/obras/${work.id}/despesas`}>
          <ArrowLeft aria-hidden="true" size={14} />
          <span>Voltar para despesas</span>
        </Link>
        <div className="max-lg:text-right">
          <p className="ui-page-eyebrow max-lg:hidden">{work.name}</p>
          <h1 className="ui-page-title text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)]">Nova despesa</h1>
        </div>
      </div>
      {categories.data?.length ? null : (
        <p className="text-sm text-[var(--muted)]" role="note">
          {categories.error ? "Não foi possível carregar as categorias. Recarregue a página." : role === "owner" ? (
            <>
              Esta obra ainda não tem categorias. Crie uma em{" "}
              <Link className="underline" href={`/obras/${work.id}/categorias`}>Categorias</Link>.
            </>
          ) : "Esta obra ainda não tem categorias. Peça ao dono da obra para criar uma."}
        </p>
      )}
      <ExpenseForm
        categories={categories.data ?? []}
        counterparties={counterparties}
        values={{ amount: "", counterparty: "", description: "", notes: "", occurredOn: todayISO() }}
        canMarkPaid={role === "owner"}
        workId={work.id}
      />
    </div>
  );
}
