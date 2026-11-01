export type OverrunRisk = "over" | "watch" | "ok" | "no-budget";

export interface CategoryForecastInput {
  name: string;
  plannedCents: number;
  spentCents: number;
  monthlyCents: Record<string, number>;
}

export interface CategoryForecast {
  name: string;
  risk: OverrunRisk;
  projectedCents: number;
  overByCents: number;
  horizonMonths: number;
}

export const DEFAULT_HORIZON_MONTHS = 3;
const RATE_MONTHS = 3;

const ymIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
const ymKey = (index: number) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;

/** Meses de calendário entre hoje e o término (arredonda para cima; 0 se já passou). */
function horizonMonths(today: string, expectedEndOn: string | null): number {
  if (!expectedEndOn) return DEFAULT_HORIZON_MONTHS;
  if (expectedEndOn <= today) return 0;
  const months = ymIndex(expectedEndOn) - ymIndex(today);
  return Math.max(1, months + (Number(expectedEndOn.slice(8, 10)) > Number(today.slice(8, 10)) ? 1 : 0));
}

export function forecastCategory(
  input: CategoryForecastInput,
  ctx: { today: string; expectedEndOn: string | null },
): CategoryForecast {
  const horizon = horizonMonths(ctx.today, ctx.expectedEndOn);
  const current = ymIndex(ctx.today);
  let last = 0;
  for (let i = 1; i <= RATE_MONTHS; i++) last += input.monthlyCents[ymKey(current - i)] ?? 0;
  const rate = last / RATE_MONTHS;
  const projectedCents = Math.round(input.spentCents + rate * horizon);
  if (input.plannedCents <= 0) return { name: input.name, risk: "no-budget", projectedCents, overByCents: 0, horizonMonths: horizon };
  const overByCents = Math.max(0, projectedCents - input.plannedCents);
  const risk: OverrunRisk = overByCents > 0 ? "over" : projectedCents >= input.plannedCents * 0.9 ? "watch" : "ok";
  return { name: input.name, risk, projectedCents, overByCents, horizonMonths: horizon };
}

const ORDER: Record<OverrunRisk, number> = { over: 0, watch: 1, ok: 2, "no-budget": 3 };

export function forecastWork(
  inputs: CategoryForecastInput[],
  ctx: { today: string; expectedEndOn: string | null },
): CategoryForecast[] {
  return inputs.map((i) => forecastCategory(i, ctx)).sort((a, b) => ORDER[a.risk] - ORDER[b.risk] || b.overByCents - a.overByCents);
}

export function forecastCategoriesFromSummary(
  categories: Array<{ name: string | null; planned_cents: number | null; spent_cents: number | null }>,
  months: Array<{ month: string | null; spent_cents: number | null }>,
  ctx: { today: string; expectedEndOn: string | null },
): CategoryForecast[] {
  const totalSpent = categories.reduce((sum, c) => sum + (c.spent_cents ?? 0), 0);
  const inputs: CategoryForecastInput[] = categories
    .filter((c): c is typeof c & { name: string } => Boolean(c.name))
    .map((c) => {
      const spentCents = c.spent_cents ?? 0;
      const plannedCents = c.planned_cents ?? 0;
      const ratio = totalSpent > 0 ? spentCents / totalSpent : 0;
      const monthlyCents: Record<string, number> = {};
      for (const m of months) {
        if (!m.month) continue;
        const ym = m.month.slice(0, 7);
        monthlyCents[ym] = Math.round((m.spent_cents ?? 0) * ratio);
      }
      return {
        name: c.name,
        plannedCents,
        spentCents,
        monthlyCents,
      };
    });

  return forecastWork(inputs, ctx);
}
