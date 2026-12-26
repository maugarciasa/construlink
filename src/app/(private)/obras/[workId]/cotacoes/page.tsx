import { notFound } from "next/navigation";
import { Disclosure, EmptyState, LoadError } from "@/components/ui";
import { todayISO } from "@/lib/format";
import { QuoteCard } from "@/modules/quotes/quote-card";
import { QuoteForm } from "@/modules/quotes/quote-form";
import { PriceSearch } from "@/modules/quotes/price-search";
import { summarizePriceHistory } from "@/modules/quotes/price-history";
import { listQuotes, loadQuoteComparisonRecords } from "@/modules/quotes/service";
import { listCategories, loadWorkData } from "@/modules/works/queries";

export const metadata = { title: "Cotações" };

export default async function QuotesPage({ params }: { params: Promise<{ workId: string }> }) {
  const { workId } = await params;
  const {
    db,
    work,
    role,
    data: [result, categories],
  } = await loadWorkData(workId, (db) =>
    Promise.all([
      listQuotes(db, workId),
      listCategories(db, workId),
    ]),
  );
  if (role === "launcher") notFound();
  const canEdit = role === "owner" && work.status === "active";
  const quotes = result.ok ? result.data : [];
  const records = quotes.length > 0 ? await loadQuoteComparisonRecords(db, workId, quotes) : [];
  const today = todayISO();

  return (
    <div className="grid gap-6">
      <div>
        <p className="ui-page-eyebrow">{work.name}</p>
        <h1 className="ui-page-title">Cotações</h1>
        <p className="ui-page-description">
          Compare os fornecedores antes de comprar.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {canEdit ? (
          <div>
            <Disclosure open={result.ok && quotes.length === 0} title="Nova cotação">
              <QuoteForm workId={work.id} />
            </Disclosure>
          </div>
        ) : null}
        <div>
          <PriceSearch workId={work.id} />
        </div>
      </div>

      {records === null ? <LoadError>Não foi possível carregar o histórico de preços.</LoadError> : null}
      {!result.ok ? (
        <LoadError>Não foi possível carregar as cotações.</LoadError>
      ) : quotes.length === 0 ? (
        <EmptyState
          description={canEdit ? "Crie uma cotação para o item e anote o preço de cada fornecedor." : "Ainda não há cotações nesta obra."}
          title="Nenhuma cotação ainda"
        />
      ) : (
        <ul className="grid gap-4">
          {quotes.map((quote) => {
            const priceSummary = summarizePriceHistory(quote.item, records ?? []);
            return (
              <li key={quote.id}>
                <QuoteCard
                  canEdit={canEdit}
                  categories={categories.data ?? []}
                  priceSummary={priceSummary}
                  quote={quote}
                  today={today}
                  workId={work.id}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
