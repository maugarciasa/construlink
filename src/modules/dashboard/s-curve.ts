import { formatBRL, formatMonthBR, formatMonthShortBR } from "@/lib/format";

const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;

const indexToMonth = (index: number) => {
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}-01`;
};

export interface SCurvePoint {
  month: string;
  label: string;
  isCurrent: boolean;
  isPast: boolean;
  actualCents: number | null;
  plannedCents: number;
}

export type SCurveStatus = "ahead" | "behind" | "on_track" | "no_budget";

export interface SCurveSummary {
  points: SCurvePoint[];
  maxCents: number;
  totalBudgetCents: number;
  currentActualCents: number;
  currentPlannedCents: number;
  varianceCents: number;
  variancePercent: number;
  status: SCurveStatus;
  summaryText: string;
  hasBudget: boolean;
  hasExpectedEnd: boolean;
}

/**
 * Constrói os dados da Curva S (Previsto Acumulado vs Real Acumulado) para a obra.
 * Usa interpolação smoothstep (3t² - 2t³) para modelar a progressão acumulada em S
 * típica da construção civil, comparando o gasto real mês a mês com o previsto.
 */
export function buildSCurveData(input: {
  history: { month: string; spent_cents: number }[];
  budgetCents: number;
  expectedEndOn: string | null;
  today: string;
}): SCurveSummary {
  const { history, expectedEndOn, today } = input;
  const budgetCents = Math.max(0, input.budgetCents);
  const currentMonth = today.slice(0, 7) + "-01";
  const currentIdx = monthIndex(currentMonth);

  const spentMap = new Map<number, number>();
  for (const row of history) {
    if (row.month) {
      const idx = monthIndex(row.month);
      spentMap.set(idx, (spentMap.get(idx) ?? 0) + (row.spent_cents ?? 0));
    }
  }

  const monthsWithExpenses = Array.from(spentMap.entries())
    .filter(([, cents]) => cents > 0)
    .map(([idx]) => idx);

  const firstMonthIdx = monthsWithExpenses.length > 0
    ? Math.min(...monthsWithExpenses)
    : (history.length > 0 && history[0].month ? monthIndex(history[0].month) : currentIdx);

  const startIdx = Math.min(firstMonthIdx, currentIdx);

  let endIdx: number;
  let plannedEndIdx: number | null = null;
  const hasExpectedEnd = Boolean(expectedEndOn && expectedEndOn.length >= 7);

  if (hasExpectedEnd && expectedEndOn) {
    plannedEndIdx = monthIndex(expectedEndOn.slice(0, 7) + "-01");
    endIdx = Math.max(plannedEndIdx, currentIdx);
  } else {
    endIdx = Math.max(currentIdx + 2, startIdx + 5);
  }

  if (endIdx <= startIdx) {
    endIdx = startIdx + 1;
  }

  const totalPoints = endIdx - startIdx + 1;
  const plannedHorizon = plannedEndIdx !== null ? Math.max(2, plannedEndIdx - startIdx + 1) : totalPoints;

  let runningActual = 0;
  const points: SCurvePoint[] = [];

  for (let idx = startIdx; idx <= endIdx; idx++) {
    const monthIso = indexToMonth(idx);
    const label = formatMonthShortBR(monthIso);
    const isCurrent = idx === currentIdx;
    const isPast = idx <= currentIdx;

    const monthSpent = spentMap.get(idx) ?? 0;
    runningActual += monthSpent;

    const actualCents = isPast ? runningActual : null;

    let plannedCents = 0;
    if (budgetCents > 0) {
      const offset = idx - startIdx;
      if (plannedEndIdx !== null && idx >= plannedEndIdx) {
        plannedCents = budgetCents;
      } else {
        const t = (offset + 1) / plannedHorizon;
        const clampedT = Math.max(0, Math.min(1, t));
        const progress = 3 * clampedT * clampedT - 2 * clampedT * clampedT * clampedT;
        plannedCents = Math.round(budgetCents * progress);
      }
    }

    points.push({
      month: monthIso,
      label,
      isCurrent,
      isPast,
      actualCents,
      plannedCents,
    });
  }

  const currentPoint = points.find((p) => p.isCurrent) ?? points[points.length - 1];
  const currentActualCents = currentPoint.actualCents ?? runningActual;
  const currentPlannedCents = currentPoint.plannedCents;

  const varianceCents = currentActualCents - currentPlannedCents;
  const variancePercent = currentPlannedCents > 0
    ? Math.round((varianceCents / currentPlannedCents) * 100)
    : 0;

  const hasBudget = budgetCents > 0;
  let status: SCurveStatus = "no_budget";
  if (hasBudget) {
    if (variancePercent > 5) {
      status = "behind";
    } else if (variancePercent < -5) {
      status = "ahead";
    } else {
      status = "on_track";
    }
  }

  const allActuals = points.map((p) => p.actualCents ?? 0);
  const allPlanned = points.map((p) => p.plannedCents);
  const maxCents = Math.max(1, budgetCents, ...allActuals, ...allPlanned);

  const startLabel = formatMonthBR(points[0].month);
  const endLabel = formatMonthBR(points[points.length - 1].month);
  let summaryText = `Curva S acumulada de ${startLabel} a ${endLabel}.`;
  if (hasBudget) {
    summaryText += ` Orçamento previsto total: ${formatBRL(budgetCents)}. Gasto real acumulado até ${formatMonthBR(currentPoint.month)}: ${formatBRL(currentActualCents)} (previsto até aqui: ${formatBRL(currentPlannedCents)}`;
    if (variancePercent !== 0) {
      summaryText += `, variação de ${variancePercent > 0 ? "+" : ""}${variancePercent}%).`;
    } else {
      summaryText += `, em linha com o planejado).`;
    }
  } else {
    summaryText += ` Gasto real acumulado até ${formatMonthBR(currentPoint.month)}: ${formatBRL(currentActualCents)}. Nenhum orçamento previsto cadastrado.`;
  }

  return {
    points,
    maxCents,
    totalBudgetCents: budgetCents,
    currentActualCents,
    currentPlannedCents,
    varianceCents,
    variancePercent,
    status,
    summaryText,
    hasBudget,
    hasExpectedEnd,
  };
}
