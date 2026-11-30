"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Card, CardContent, CardHeader, Input, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { searchPriceHistoryAction } from "./actions";
import { summarizePriceHistory, type ItemPriceSummary, type PriceRecord } from "./price-history";

export function PriceSearch({ workId, records }: { workId?: string; records?: PriceRecord[] }) {
  const [query, setQuery] = useState("");
  const [remoteSummary, setRemoteSummary] = useState<ItemPriceSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef(0);
  const trimmed = query.trim();

  function handleQueryChange(next: string) {
    setQuery(next);
    const nextTrimmed = next.trim();
    if (!workId || nextTrimmed.length < 2) {
      requestRef.current += 1;
      setRemoteSummary(null);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
  }

  useEffect(() => {
    if (!workId || trimmed.length < 2) return;
    let cancelled = false;
    const token = ++requestRef.current;
    const timer = window.setTimeout(async () => {
      const res = await searchPriceHistoryAction(workId, trimmed).catch(() => ({
        ok: false as const,
        error: "Não foi possível pesquisar agora.",
      }));
      if (cancelled || token !== requestRef.current) return;
      setLoading(false);
      if (res.ok) {
        setRemoteSummary(res.data);
      } else {
        setError(res.error);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [workId, trimmed]);

  const summary = trimmed.length >= 2
    ? workId
      ? remoteSummary
      : summarizePriceHistory(trimmed, records ?? [])
    : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Search size={16} className="text-[var(--muted)]" />
          <h2 className="ui-card-title text-base">Pesquisar histórico de insumos</h2>
        </div>
        <p className="text-xs text-[var(--muted)]">
          Consulte preços pagos e cotações anteriores desta obra para planejar novas compras.
        </p>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Input
          type="search"
          placeholder="Ex: cimento, areia, brita, tinta..."
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          aria-label="Buscar insumo no histórico"
        />

        {loading ? <p className="text-xs text-[var(--muted)]" role="status">Pesquisando…</p> : null}
        {error ? <p className="text-xs text-[var(--danger-text)]" role="alert">{error}</p> : null}

        {trimmed.length >= 2 && !loading && !error && summary ? (
          summary.matchCount === 0 ? (
            <p className="text-xs text-[var(--muted)]">Nenhum registro anterior encontrado para &quot;{trimmed}&quot;.</p>
          ) : (
            <div className="grid gap-2">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)] bg-[var(--surface-soft)] p-2.5 rounded-lg border border-[var(--line)]">
                {summary.lastPaid ? (
                  <span>Último pago: <strong>{formatBRL(summary.lastPaid.amountCents)}</strong> ({summary.lastPaid.counterparty})</span>
                ) : null}
                {summary.lowestPrice ? (
                  <span>Menor preço: <strong>{formatBRL(summary.lowestPrice.amountCents)}</strong> ({summary.lowestPrice.counterparty})</span>
                ) : null}
                {summary.averageCents ? (
                  <span>Média: <strong>{formatBRL(summary.averageCents)}</strong></span>
                ) : null}
              </div>

              <Table caption={`Histórico de preços para ${trimmed}`} className="text-xs">
                <TableHead>
                  <TableRow>
                    <TableHeader>Data</TableHeader>
                    <TableHeader>Descrição</TableHeader>
                    <TableHeader>Fornecedor</TableHeader>
                    <TableHeader numeric>Valor</TableHeader>
                    <TableHeader>Origem</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {summary.history.slice(0, 10).map((r) => (
                    <TableRow key={`${r.source}-${r.id}`}>
                      <TableCell>{r.occurredOn}</TableCell>
                      <TableCell className="break-words">{r.itemDescription}</TableCell>
                      <TableCell className="break-words">{r.counterparty}</TableCell>
                      <TableCell numeric><NumericText>{formatBRL(r.amountCents)}</NumericText></TableCell>
                      <TableCell>{r.source === "expense" ? "Despesa" : "Cotação"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )
        ) : null}
      </CardContent>
    </Card>
  );
}
