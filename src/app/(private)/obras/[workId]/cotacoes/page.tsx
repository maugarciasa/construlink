import { notFound } from "next/navigation";
import { EmptyState } from "@/components/ui";
import { todayISO } from "@/lib/format";
import { QuoteCard } from "@/modules/quotes/quote-card";
import { QuoteForm } from "@/modules/quotes/quote-form";
import { listQuotes } from "@/modules/quotes/service";
import { loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Cotações" };

export default async function QuotesPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const { work, role, data: [result, categories] } = await loadWorkData(workId, (db) =>
    Promise.all([
      listQuotes(db, workId),
      db.from("categories").select("id, name").eq("work_id", workId).order("position"),
    ]),
  );
  if (role === "launcher") notFound();
  const canEdit = role === "owner";
  const quotes = result.ok ? result.data : [];
  const today = todayISO();

  return (
    <div className="grid gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Cotações</h1>
        <p className="ui-page-description">
          Compare os orçamentos dos fornecedores antes de comprar. A proposta escolhida pode virar uma despesa a pagar.
        </p>
      </div>
      {canEdit ? (
        <div className="max-w-xl">
          <QuoteForm workId={work.id} />
        </div>
      ) : null}
      {!result.ok ? (
        <p className="text-sm text-[var(--danger-text)]" role="alert">{result.error}</p>
      ) : quotes.length === 0 ? (
        <EmptyState
          description={canEdit ? "Crie uma cotação para o item e anote o preço de cada fornecedor." : "Ainda não há cotações nesta obra."}
          title="Nenhuma cotação ainda"
        />
      ) : (
        <ul className="grid gap-4">
          {quotes.map((quote) => (
            <li key={quote.id}>
              <QuoteCard canEdit={canEdit} categories={categories.data ?? []} quote={quote} today={today} workId={work.id} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
