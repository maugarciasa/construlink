import type { FinancialSummary } from "../dashboard/summary";
import type { FinancialActivityRow } from "../finance/activity";
import type { FinancialCostDimensions } from "./cost-dimensions";

export type ReportFilters = {
  from?: string;
  to?: string;
  counterpartyId?: string;
  categoryId?: string;
  stageId?: string;
  environmentId?: string;
};

export type ReportDocument = {
  templateVersion: string;
  work: { id: string; name: string };
  generatedAt: string;
  filters: ReportFilters;
  dimensionFiltersApplied: {
    events: true;
    recognizedCostsAndCommitments: true;
    eventCommitmentAndRecognition: true;
    eventPaidAndCash: false;
    payables: false;
    supplierPaidAndCash: false;
  };
  summary: FinancialSummary;
  events: FinancialActivityRow[];
  costDimensions: FinancialCostDimensions;
  eventsTruncated?: boolean;
  payables: ReportPayables;
  suppliers: ReportCounterparties;
  professionals: ReportCounterparties;
};

export const REPORT_DIMENSION_FILTER_NOTICE =
  "O compromisso e o custo reconhecido dos eventos somam somente os itens correspondentes ao filtro dimensional. O pagamento e o caixa de cada evento permanecem integrais, pois não há rateio por item; parcelas e totais pagos/caixa por fornecedor ou profissional também não seguem esse filtro.";

export function getReportDimensionFilterNotice(report: Pick<ReportDocument, "filters" | "dimensionFiltersApplied">) {
  const hasDimensionFilter = Boolean(report.filters.categoryId || report.filters.stageId || report.filters.environmentId);
  return hasDimensionFilter && (!report.dimensionFiltersApplied.eventPaidAndCash
    || !report.dimensionFiltersApplied.payables || !report.dimensionFiltersApplied.supplierPaidAndCash)
    ? REPORT_DIMENSION_FILTER_NOTICE
    : null;
}

export type ReportMetric = { label: string; cents: string | null; unavailable?: string };

export type ReportPayable = {
  installmentId: string;
  obligationId: string;
  dueOn: string;
  description: string;
  counterpartyId: string;
  counterparty: string;
  originalCents: string;
  adjustedCents: string;
  settledCents: string;
  remainingCents: string;
  status: "open" | "overdue" | "paid";
};

export type ReportPayables = {
  rows: ReportPayable[];
  count: number;
  remainingCents: string;
  openCents: string;
  settledCents: string;
  truncated: boolean;
};

export type ReportCounterparty = {
  counterpartyId: string;
  name: string;
  specialty?: string;
  recognizedCents: string;
  commitmentCents: string;
  payableCents: string;
  paidCents: string;
  cashCents: string;
};

export type ReportCounterparties = {
  rows: ReportCounterparty[];
  count: number;
  recognizedCents: string;
  commitmentCents: string;
  payableCents: string;
  paidCents: string;
  cashCents: string;
  truncated: boolean;
};
