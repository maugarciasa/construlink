export type BudgetAlertLevel = "warning" | "danger";

export interface BudgetAlertInfo {
  level: BudgetAlertLevel;
  label: "Atenção" | "Estourou";
  percent: number;
}

/** Atenção a partir de 80% do previsto (100% inclusive); Estourou acima de 100%. Sem previsto, sem alerta. */
export function budgetAlert(plannedCents: number, spentCents: number): BudgetAlertInfo | null {
  if (plannedCents <= 0) return null;
  const ratio = (spentCents * 100) / plannedCents;
  // ceil/floor keep the percent consistent with the label: 100.01% shows 101, 99.9% shows 99
  if (spentCents > plannedCents) return { level: "danger", label: "Estourou", percent: Math.ceil(ratio) };
  // integer comparison: spent / planned >= 0.8
  if (spentCents * 5 >= plannedCents * 4) return { level: "warning", label: "Atenção", percent: Math.floor(ratio) };
  return null;
}
