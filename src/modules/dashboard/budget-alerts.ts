export type BudgetAlertLevel = "warning" | "danger";

export interface BudgetAlertInfo {
  level: BudgetAlertLevel;
  label: "Atenção" | "Estourou";
  percent: number;
}

/** Percentual do previsto: arredonda para baixo até 100% e para cima acima disso (nunca mostra 100% antes de gastar tudo). */
export function budgetPercent(plannedCents: number, spentCents: number): number {
  const ratio = (spentCents * 100) / plannedCents;
  return spentCents > plannedCents ? Math.ceil(ratio) : Math.floor(ratio);
}

/** Atenção a partir de 80% do previsto (100% inclusive); Estourou acima de 100%. Sem previsto, sem alerta. */
export function budgetAlert(plannedCents: number, spentCents: number): BudgetAlertInfo | null {
  if (plannedCents <= 0) return null;
  if (spentCents > plannedCents) return { level: "danger", label: "Estourou", percent: budgetPercent(plannedCents, spentCents) };
  // integer comparison: spent / planned >= 0.8
  if (spentCents * 5 >= plannedCents * 4) return { level: "warning", label: "Atenção", percent: budgetPercent(plannedCents, spentCents) };
  return null;
}
