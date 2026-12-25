import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, Card, LoadError, NumericText } from "@/components/ui";
import { formatBRL, formatDateBR } from "@/lib/format";
import type { PayablesSummary, PendingExpense } from "./payables";
import type { CategoryForecast } from "./overrun";
import { OverrunList } from "./overrun-card";
import type { Projection } from "./projection";

/** Cartão de total: o valor encolhe com a largura do cartão (container query) para caber R$ 1.234.567,89 no celular. */
export function StatCard({ label, cents, primary, children }: { label: string; cents: number; primary?: boolean; children?: ReactNode }) {
  return (
    <Card className="stat-card" data-primary={primary || undefined}>
      <p className="text-sm font-medium text-[var(--muted)]">{label}</p>
      <p className="stat-value"><NumericText>{formatBRL(cents)}</NumericText></p>
      {children}
    </Card>
  );
}

const MAX_OVERDUE = 5;

function DueList({ expenses, dateOf }: { expenses: PendingExpense[]; dateOf: (iso: string) => string }) {
  return (
    <ul className="grid gap-2">
      {expenses.map((e) => (
        <li className="flex items-baseline justify-between gap-3 text-sm" key={e.id}>
          <span className="min-w-0 grow basis-40 [overflow-wrap:anywhere]">
            <span className="tabular-nums text-[var(--muted)]">{dateOf(e.due_on as string)}</span> {e.description}
          </span>
          <NumericText className="shrink-0 font-semibold">{formatBRL(e.amount_cents)}</NumericText>
        </li>
      ))}
    </ul>
  );
}

export function PayablesCard({ workId, payables }: { workId: string; payables: PayablesSummary | null }) {
  if (!payables) {
    return (
      <Card aria-labelledby="payables-title" className="grid gap-3" role="region">
        <h2 className="text-base font-bold" id="payables-title">A pagar</h2>
        <LoadError>Não foi possível carregar as contas a pagar.</LoadError>
      </Card>
    );
  }
  const { totalCents, count, overdue, upcoming } = payables;
  const hiddenOverdue = overdue.length - MAX_OVERDUE;
  if (count === 0) {
    return (
      <Card aria-labelledby="payables-title" className="payables-empty" role="region">
        <h2 className="text-base font-bold" id="payables-title">A pagar</h2>
        <p className="text-sm text-[var(--muted)]">Nada a pagar.</p>
      </Card>
    );
  }
  return (
    <Card aria-labelledby="payables-title" className="grid gap-3" role="region">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold" id="payables-title">A pagar</h2>
        {overdue.length ? (
          <Badge className="payment-badge" variant="danger">
            {overdue.length} {overdue.length === 1 ? "vencida" : "vencidas"}
          </Badge>
        ) : null}
      </div>
      <p>
        <span className="stat-value"><NumericText>{formatBRL(totalCents)}</NumericText></span>
        <span className="text-sm text-[var(--muted)]"> em {count} {count === 1 ? "despesa" : "despesas"}</span>
      </p>
      {overdue.length ? (
        <div className="grid gap-2">
          <h3 className="text-sm font-semibold alert-text-danger">Já venceram</h3>
          {/* data completa: uma conta atrasada pode ser do ano passado */}
          <DueList dateOf={formatDateBR} expenses={overdue.slice(0, MAX_OVERDUE)} />
          {hiddenOverdue > 0 ? <p className="text-sm text-[var(--muted)]">e mais {hiddenOverdue} {hiddenOverdue === 1 ? "vencida" : "vencidas"}</p> : null}
        </div>
      ) : null}
      {upcoming.length ? (
        <div className="grid gap-2">
          <h3 className="text-sm font-semibold text-[var(--muted)]">Vencem nos próximos 7 dias</h3>
          <DueList dateOf={(iso) => formatDateBR(iso).slice(0, 5)} expenses={upcoming} />
        </div>
      ) : (
        <p className="text-sm text-[var(--muted)]">Nada vence nos próximos 7 dias.</p>
      )}
      <Link className="ui-button ui-button-secondary justify-self-start" href={`/obras/${workId}/despesas?situacao=a-pagar`}>
        Ver despesas a pagar
      </Link>
    </Card>
  );
}

/** Custo final estimado e, logo abaixo, as categorias que puxam o estouro: um cartão em vez de dois. */
export function ProjectionCard({ projection, budgetCents, expectedEndOn, critical = [] }: { projection: Projection; budgetCents: number; expectedEndOn: string; critical?: CategoryForecast[] }) {
  const over = projection.projectedCents - budgetCents;
  return (
    <Card aria-labelledby="projection-title" className="grid gap-2" role="region">
      <h2 className="text-base font-bold" id="projection-title">Projeção</h2>
      <p>
        No ritmo atual, a obra vai custar cerca de <strong className="whitespace-nowrap"><NumericText>{formatBRL(projection.projectedCents)}</NumericText></strong> até o fim.
      </p>
      <p className="text-sm text-[var(--muted)]">
        Média de <NumericText>{formatBRL(projection.monthlyAverageCents)}</NumericText> por mês até {formatDateBR(expectedEndOn)}.
      </p>
      {budgetCents > 0 ? (
        over > 0 ? (
          <p className="text-sm font-semibold alert-text-danger">
            <NumericText>{formatBRL(over)}</NumericText> acima do orçamento de <NumericText>{formatBRL(budgetCents)}</NumericText>.
          </p>
        ) : (
          <p className="text-sm">Dentro do orçamento de <NumericText>{formatBRL(budgetCents)}</NumericText>.</p>
        )
      ) : (
        <p className="text-sm text-[var(--muted)]">Sem orçamento para comparar.</p>
      )}
      {critical.length ? (
        <div className="mt-1 grid gap-2">
          <h3 className="text-sm font-semibold text-[var(--muted)]">Categorias no limite</h3>
          <OverrunList critical={critical} />
        </div>
      ) : null}
    </Card>
  );
}
