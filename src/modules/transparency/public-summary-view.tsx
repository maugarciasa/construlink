import { Badge, Card, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL, formatDateBR } from "@/lib/format";
import { percentSpent, type PublicSummary } from "./summary";

function Stat({ label, cents, className = "" }: { label: string; cents: number; className?: string }) {
  return (
    <Card className={`stat-card ${className}`}>
      <p className="text-sm text-[var(--muted)]">{label}</p>
      <p className="stat-value"><NumericText>{formatBRL(cents)}</NumericText></p>
    </Card>
  );
}

/** Só texto dos campos já validados por `parsePublicSummary`; o React escapa tudo. */
export function PublicSummaryView({ summary }: { summary: PublicSummary }) {
  const { totals, budget, categories, progress } = summary;
  const percent = totals && budget ? percentSpent(totals.spentCents, budget.plannedCents) : null;
  const showPlanned = categories?.some((c) => c.plannedCents !== undefined) ?? false;
  return (
    <div className="grid gap-4">
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold">{summary.title ?? "Acompanhamento da obra"}</h1>
        <p className="text-[var(--muted)]">{summary.workName}</p>
        <div className="flex flex-wrap items-center gap-2">
          {summary.status === "archived" ? <Badge variant="neutral">Obra arquivada</Badge> : null}
          {summary.expectedEndOn ? <span className="text-sm text-[var(--muted)]">Previsão de término: {formatDateBR(summary.expectedEndOn)}</span> : null}
        </div>
        <p className="text-sm text-[var(--muted)]">O nome da obra, o título e a previsão de término sempre aparecem neste link.</p>
      </header>

      {progress ? (
        <Card className="grid gap-2">
          <p className="text-sm text-[var(--muted)]">Andamento da obra: <NumericText>{progress.percent}%</NumericText> (atualizado em {formatDateBR(progress.asOf)})</p>
          <progress aria-label="Andamento da obra" className="budget-progress" max={100} value={progress.percent} />
        </Card>
      ) : null}

      {totals ? (
        <section aria-label="Totais" className="grid gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3">
          <Stat className="min-[360px]:col-span-2 sm:col-span-1" label="Gasto total" cents={totals.spentCents} />
          <Stat label="Pago" cents={totals.paidCents} />
          <Stat label="A pagar" cents={totals.pendingCents} />
        </section>
      ) : null}

      {budget ? (
        <Card className="grid gap-2">
          <p className="text-sm text-[var(--muted)]">Previsto</p>
          <p className="stat-value"><NumericText>{formatBRL(budget.plannedCents)}</NumericText></p>
          {percent !== null ? (
            <>
              <progress aria-label="Quanto do previsto já foi gasto" className="budget-progress" max={100} value={Math.min(percent, 100)} />
              <p className="text-sm text-[var(--muted)]">{percent}% do previsto já foi gasto</p>
            </>
          ) : null}
        </Card>
      ) : null}

      {categories ? (
        <Table caption="Gasto por categoria" className="data-table-stack">
          <TableHead>
            <TableRow>
              <TableHeader>Categoria</TableHeader>
              <TableHeader numeric>Gasto</TableHeader>
              {showPlanned ? <TableHeader numeric>Previsto</TableHeader> : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {categories.map((c, i) => (
              <TableRow key={i}>
                <TableCell label="Categoria">{c.name}</TableCell>
                <TableCell label="Gasto" numeric><NumericText>{formatBRL(c.spentCents)}</NumericText></TableCell>
                {showPlanned ? (
                  <TableCell label="Previsto" numeric>
                    {c.plannedCents !== undefined ? <NumericText>{formatBRL(c.plannedCents)}</NumericText> : "—"}
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}

      <p className="text-sm text-[var(--muted)]">
        Resumo somente leitura, atualizado ao abrir a página. Para sua segurança, descrições, fornecedores, notas fiscais e o texto do diário de obra não aparecem aqui.
      </p>
    </div>
  );
}
