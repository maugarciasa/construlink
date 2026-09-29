import type { FinancialSummary } from "../dashboard/summary";
import type { ReportMetric } from "./types";

export const reportCostDomains = ["construction", "land", "documentation", "financing", "other", "total"] as const;
export const reportCostDomainLabels: Record<(typeof reportCostDomains)[number], string> = {
  construction: "Construção",
  land: "Terreno",
  documentation: "Documentação",
  financing: "Financiamento",
  other: "Outros",
  total: "Total",
};

export function getReportMetrics(summary: FinancialSummary): ReportMetric[] {
  return [
    { label: "Orçamento inicial consolidado", cents: summary.budgetInitial?.total ?? null, unavailable: "Não definido" },
    { label: "Orçamento vigente consolidado", cents: summary.budgetCurrent?.total ?? null, unavailable: "Não definido" },
    { label: "Orçamento inicial da construção", cents: summary.budgetInitial?.construction ?? null, unavailable: "Não definido" },
    { label: "Orçamento vigente da construção", cents: summary.budgetCurrent?.construction ?? null, unavailable: "Não definido" },
    { label: "Custo reconhecido consolidado", cents: summary.recognized.total },
    { label: "Custo realizado da construção", cents: summary.recognized.construction },
    { label: "Compromisso em aberto consolidado", cents: summary.commitmentOpen.total },
    { label: "Compromisso em aberto da construção", cents: summary.commitmentOpen.construction },
    { label: "Variação realizada da construção", cents: summary.budgetVarianceConstructionCents, unavailable: "Orçamento não definido" },
    { label: "Total pago", cents: summary.paidCents },
    { label: "Total a pagar", cents: summary.payableCents },
    { label: "Saldo financeiro", cents: summary.cashBalanceCents },
    {
      label: summary.forecastStatus === "stale" ? "Custo estimado final · revisão desatualizada"
        : summary.forecastStatus === "partial" ? "Custo estimado final · projeção parcial" : "Custo estimado final · revisado",
      cents: summary.estimatedFinalConstructionCents,
      unavailable: "Sem projeção",
    },
    {
      label: summary.forecastStatus === "stale" ? "Variação estimada · revisão desatualizada"
        : summary.forecastStatus === "partial" ? "Variação estimada · projeção parcial" : "Variação estimada final",
      cents: summary.estimatedFinalVarianceConstructionCents,
      unavailable: "Sem projeção comparável",
    },
    { label: "Principal do financiamento em aberto", cents: summary.loanPrincipalOutstandingCents },
  ];
}
