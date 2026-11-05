import { useId } from "react";
import { formatBRL, formatBRLCompact, formatMonthBR, formatMonthShortBR } from "@/lib/format";

type Month = { month: string; spentCents: number };

function chartSummary(months: Month[]) {
  const first = formatMonthBR(months[0].month);
  const last = months[months.length - 1];
  const total = months.reduce((sum, m) => sum + m.spentCents, 0);
  if (total === 0) return `Gasto por mês de ${first} a ${formatMonthBR(last.month)}: nenhum gasto no período.`;
  const peak = months.reduce((best, m) => (m.spentCents > best.spentCents ? m : best));
  return `Gasto por mês de ${first} a ${formatMonthBR(last.month)}. Total ${formatBRL(total)}. Maior mês ${formatMonthBR(peak.month)}, ${formatBRL(peak.spentCents)}. Este mês ${formatBRL(last.spentCents)}.`;
}

/** Barras em CSS puro, mais recente à direita; a tabela escondida dá o detalhe aos leitores de tela. */
export function MonthChart({ months, hideTitle }: { months: Month[]; hideTitle?: boolean }) {
  const titleId = useId();
  const max = Math.max(1, ...months.map((m) => m.spentCents));
  return (
    <section aria-label={hideTitle ? "Gasto por mês" : undefined} aria-labelledby={hideTitle ? undefined : titleId} className="grid min-w-0 gap-3">
      {hideTitle ? null : <h2 className="text-base font-bold" id={titleId}>Gasto por mês</h2>}
      {/* row-reverse with newest first: the scroll starts at the right edge, on the current month */}
      <div aria-label={chartSummary(months)} className="month-chart" role="img" tabIndex={0}>
        {[...months].reverse().map((m, i) => (
          <div className="month-chart-item" data-current={i === 0 || undefined} data-empty={!m.spentCents || undefined} key={m.month}>
            <span className="month-chart-value">{m.spentCents ? formatBRLCompact(m.spentCents) : "—"}</span>
            <span className="month-chart-track">
              <span className="month-chart-bar" style={{ height: m.spentCents ? `max(4px, ${(m.spentCents / max) * 100}%)` : "2px" }} />
            </span>
            <span className="month-chart-label">{formatMonthShortBR(m.month)}</span>
          </div>
        ))}
      </div>
      <div className="sr-only">
        <table>
          <caption>Gasto por mês, últimos 12 meses</caption>
          <thead>
            <tr>
              <th scope="col">Mês</th>
              <th scope="col">Gasto</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <td>{formatMonthBR(m.month)}</td>
                <td>{formatBRL(m.spentCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
