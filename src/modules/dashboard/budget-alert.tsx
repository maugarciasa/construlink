import { TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui";
import { budgetAlert } from "./budget-alerts";

/** Selo "Atenção" (>= 80% do previsto) ou "Estourou" (> 100%) de uma categoria. */
export function BudgetAlert({ plannedCents, spentCents }: { plannedCents: number; spentCents: number }) {
  const alert = budgetAlert(plannedCents, spentCents);
  if (!alert) return null;
  return (
    <Badge className="budget-alert" variant={alert.level}>
      <TriangleAlert aria-hidden="true" size={12} />
      {alert.label} · {alert.percent}%
    </Badge>
  );
}
