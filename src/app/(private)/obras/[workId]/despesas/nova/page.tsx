import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { todayISO } from "@/lib/format";
import { CategoryEmptyState } from "@/modules/expenses/category-empty-state";
import { ExpenseForm } from "@/modules/expenses/expense-form";
import { listCounterparties, listRecentCounterparties, listWorkProducts } from "@/modules/expenses/service";
import { canLaunchExpense, canSeeMoney } from "@/modules/sharing/access";
import { listCategories, loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Nova despesa" };

export default async function NewExpensePage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: [categories, counterparties, products, recentCounterparties] } = await loadWorkData(workId, (db) => Promise.all([
    listCategories(db, workId),
    listCounterparties(db, workId),
    listWorkProducts(db, workId, true),
    listRecentCounterparties(db, workId),
  ]));
  if (!canLaunchExpense(role) || work.status === "archived") redirect(`/obras/${work.id}/despesas`);
  const hasCategories = Boolean(categories.data?.length);
  const safeProducts = canSeeMoney(role)
    ? products
    : products.map((p) => ({ id: p.id, name: p.name, defaultUnit: p.defaultUnit, defaultCategoryId: p.defaultCategoryId }));

  return (
    <div className="grid max-w-2xl gap-3 max-lg:gap-1.5">
      <div className="expense-page-head flex flex-col max-lg:flex-row max-lg:items-center max-lg:gap-1">
        <Link className="ui-page-back inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)] transition-colors mb-0.5 max-lg:mb-0 max-lg:-ml-3 max-lg:min-w-11 max-lg:justify-center" href={`/obras/${work.id}/despesas`}>
          <ArrowLeft aria-hidden="true" className="max-lg:size-5" size={14} />
          <span className="max-lg:sr-only">Voltar para despesas</span>
        </Link>
        <div className="min-w-0">
          <p className="ui-page-eyebrow truncate">{work.name}</p>
          <h1 className="ui-page-title text-xl sm:text-2xl font-bold tracking-tight text-[var(--text)]">Nova despesa</h1>
        </div>
      </div>
      {hasCategories ? (
        <ExpenseForm
          categories={categories.data ?? []}
          counterparties={counterparties}
          recentCounterparties={recentCounterparties}
          products={safeProducts}
          values={{ amount: "", counterparty: "", description: "", notes: "", occurredOn: todayISO() }}
          canMarkPaid={role === "owner"}
          workId={work.id}
        />
      ) : (
        <CategoryEmptyState hasError={Boolean(categories.error)} isOwner={role === "owner"} workId={work.id} />
      )}
    </div>
  );
}
