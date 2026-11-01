"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Card, CardContent, CardHeader, Input, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL } from "@/lib/format";
import { summarizePriceHistory, type PriceRecord } from "./price-history";

export function PriceSearch({ records }: { records: PriceRecord[] }) {
  const [query, setQuery] = useState("");
  const trimmed = query.trim();
  const summary = trimmed.length >= 2 ? summarizePriceHistory(trimmed, records) : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Search size={16} className="text-[var(--muted-text)]" />
          <h2 className="ui-card-title text-base">Pesquisar histórico de insumos</h2>
        </div>
        <p className="text-xs text-[var(--muted-text)]">
          Consulte preços pagos e cotações anteriores desta obra para planejar novas compras.
        </p>
      </CardHeader>
      <CardContent className="grid gap-3">
        <Input
          type="search"
          placeholder="Ex: cimento, areia, brita, tinta..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Buscar insumo no histórico"
        />

        {trimmed.length >= 2 && summary ? (
          summary.matchCount === 0 ? (
            <p className="text-xs text-[var(--muted-text)]">Nenhum registro anterior encontrado para &quot;{trimmed}&quot;.</p>
          ) : (
            <div className="grid gap-2">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted-text)] bg-[var(--surface-muted)] p-2.5 rounded-lg border border-[var(--border)]">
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
