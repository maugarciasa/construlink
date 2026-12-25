import Link from "next/link";
import { Badge, Card, CardContent, Disclosure, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { ChooseOfferButton, DeleteQuote, LaunchForm, OfferForm } from "./quote-form";
import { quantityText, type QuoteView } from "./service";
import { compareOfferWithHistory, type ItemPriceSummary } from "./price-history";

/** Server Component: uma cotação com as propostas da mais barata para a mais cara e as ações do dono. */
export function QuoteCard({
  workId,
  quote,
  categories,
  today,
  canEdit,
  priceSummary,
}: {
  workId: string;
  quote: QuoteView;
  categories: { id: string; name: string }[];
  today: string;
  canEdit: boolean;
  priceSummary?: ItemPriceSummary;
}) {
  const launched = Boolean(quote.expenseId);
  const chosen = quote.offers.find((o) => o.chosen);

  return (
    <Card>
      <CardContent>
        <div className="flex items-start justify-between gap-3">
          <div className="grid min-w-0 gap-1.5">
            <h2 className="ui-card-title break-words">{quote.item}</h2>
            <div className="flex flex-wrap items-center gap-1.5 text-sm text-[var(--muted)]">
              <span>
                <NumericText>{quantityText(quote.quantity)}</NumericText> {quote.unit}
              </span>
              {quote.status === "decided" ? <Badge variant="success">Decidida</Badge> : <Badge variant="outline">Aberta</Badge>}
              {quote.expenseId ? (
                <Link href={`/obras/${workId}/despesas/${quote.expenseId}`}>
                  <Badge variant="info">Lançada · despesa</Badge>
                </Link>
              ) : null}
            </div>
          </div>
          {canEdit ? <DeleteQuote id={quote.id} item={quote.item} workId={workId} /> : null}
        </div>

        {priceSummary && priceSummary.matchCount > 0 ? (
          <div className="mt-2 text-xs text-[var(--muted)] bg-[var(--surface-soft)] p-2 rounded-md flex flex-wrap gap-x-3 gap-y-1 items-center border border-[var(--line)]">
            <span className="font-medium text-[var(--text)]">Histórico do insumo:</span>
            {priceSummary.lastPaid ? (
              <span>
                Último pago: <strong>{formatBRL(priceSummary.lastPaid.amountCents)}</strong> ({priceSummary.lastPaid.counterparty})
              </span>
            ) : null}
            {priceSummary.lowestPrice ? (
              <span>
                Menor preço: <strong>{formatBRL(priceSummary.lowestPrice.amountCents)}</strong> ({priceSummary.lowestPrice.counterparty})
              </span>
            ) : null}
          </div>
        ) : null}

        {quote.offers.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--muted)]">Nenhuma proposta ainda.</p>
        ) : (
          <div className="mt-3">
            <Table caption={`Propostas para ${quote.item}`} className="data-table-stack">
              <TableHead>
                <TableRow>
                  <TableHeader>Fornecedor</TableHeader>
                  <TableHeader numeric>Total</TableHeader>
                  <TableHeader>Prazo</TableHeader>
                  <TableHeader>Comparação</TableHeader>
                  <TableHeader>Escolha</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {quote.offers.map((offer) => {
                  const comparison = priceSummary ? compareOfferWithHistory(offer.totalCents, priceSummary) : null;
                  return (
                    <TableRow key={offer.id}>
                      <TableCell className="break-words">
                        {offer.supplier}
                        {offer.note ? <span className="block text-sm font-normal text-[var(--muted)] break-words">{offer.note}</span> : null}
                      </TableCell>
                      <TableCell label="Total" numeric>
                        {formatBRL(offer.totalCents)}
                      </TableCell>
                      <TableCell label="Prazo">
                        {offer.deliveryDays === null ? "—" : `${offer.deliveryDays} ${offer.deliveryDays === 1 ? "dia" : "dias"}`}
                      </TableCell>
                      <TableCell label="Comparação">
                        <div className="flex flex-col gap-0.5">
                          {offer.rank === 1 ? (
                            <Badge className="self-start" variant="success">Mais barata</Badge>
                          ) : offer.diffCents > 0 ? (
                            <span className="whitespace-nowrap">
                              + <NumericText>{formatBRL(offer.diffCents)}</NumericText>
                            </span>
                          ) : (
                            "Mesmo valor"
                          )}
                          {comparison ? (
                            <span className="text-xs text-[var(--muted)]">{comparison.label}</span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell label="Escolha">
                        {offer.chosen ? (
                          <Badge variant="info">Escolhida</Badge>
                        ) : canEdit && !launched ? (
                          <ChooseOfferButton offerId={offer.id} supplier={offer.supplier} workId={workId} />
                        ) : (
                          "—"
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {canEdit && chosen && !launched ? (
          <div className="mt-3 max-w-xl">
            <Disclosure title="Lançar como despesa" variant="inline">
            <p className="mb-3 text-sm text-[var(--muted)]">
              Cria uma despesa a pagar de {formatBRL(chosen.totalCents)} com {chosen.supplier}.
            </p>
            {categories.length > 0 ? (
              <LaunchForm categories={categories} item={quote.item} quoteId={quote.id} today={today} workId={workId} />
            ) : (
              <p className="text-sm text-[var(--muted)]" role="note">
                Crie uma categoria em{" "}
                <Link className="underline" href={`/obras/${workId}/categorias`}>
                  Categorias
                </Link>{" "}
                para lançar.
              </p>
            )}
            </Disclosure>
          </div>
        ) : null}

        {canEdit && !launched ? (
          <div className="mt-1 max-w-xl">
            <Disclosure open={quote.offers.length === 0} title="Nova proposta" variant="inline">
              <OfferForm item={quote.item} quoteId={quote.id} workId={workId} />
            </Disclosure>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
