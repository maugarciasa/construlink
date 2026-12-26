const DAY_MS = 86_400_000;
const AVG_MONTH_DAYS = 365.25 / 12;

const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
const dayMs = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));

/** Meses até o término, proporcionais aos dias: o mesmo prazo vale para a obra e para cada categoria. */
export const monthsUntil = (today: string, endOn: string) => (dayMs(endOn) - dayMs(today)) / DAY_MS / AVG_MONTH_DAYS;

export interface Projection {
  projectedCents: number;
  monthlyAverageCents: number;
  remainingMonths: number;
}

/**
 * Gasto atual + média mensal dos últimos 3 meses fechados × meses até a previsão de término.
 * Só meses a partir do primeiro gasto entram na média. Sem data futura ou sem ao menos
 * um mês fechado de histórico, devolve null: nunca inventa projeção.
 */
export function projectFinalCost(input: {
  spentCents: number;
  months: { month: string; spentCents: number }[];
  today: string;
  expectedEndOn: string | null;
}): Projection | null {
  const { spentCents, months, today, expectedEndOn } = input;
  if (!expectedEndOn || expectedEndOn <= today) return null;
  const started = months.filter((m) => m.spentCents > 0).map((m) => monthIndex(m.month));
  if (started.length === 0) return null;
  const first = Math.min(...started);
  const current = monthIndex(today);
  const byMonth = new Map(months.map((m) => [monthIndex(m.month), m.spentCents]));
  const closed = [current - 3, current - 2, current - 1].filter((i) => i >= first);
  if (closed.length === 0) return null;
  const monthlyAverageCents = Math.round(closed.reduce((sum, i) => sum + (byMonth.get(i) ?? 0), 0) / closed.length);
  const remainingMonths = monthsUntil(today, expectedEndOn);
  return {
    projectedCents: spentCents + Math.round(monthlyAverageCents * remainingMonths),
    monthlyAverageCents,
    remainingMonths,
  };
}
