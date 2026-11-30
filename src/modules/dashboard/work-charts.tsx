"use client";

import { useId, useState, type KeyboardEvent } from "react";
import dynamic from "next/dynamic";
import { BarChart3, TrendingUp } from "lucide-react";
import { MonthChart } from "./month-chart";
import type { SCurveSummary } from "./s-curve";

const SCurveChart = dynamic(() => import("./s-curve-chart").then((m) => m.SCurveChart), {
  ssr: false,
  loading: () => <div className="min-h-64 animate-pulse rounded-xl border border-[var(--line)] bg-[var(--surface-soft)]" />,
});

type ChartTab = "monthly" | "scurve";

export function WorkChartsTabs({
  months,
  scurveData,
  workId,
}: {
  months: { month: string; spentCents: number }[];
  scurveData: SCurveSummary;
  workId: string;
}) {
  const [activeTab, setActiveTab] = useState<ChartTab>("monthly");
  const baseId = useId();

  const monthlyTabId = `${baseId}-tab-monthly`;
  const scurveTabId = `${baseId}-tab-scurve`;
  const monthlyPanelId = `${baseId}-panel-monthly`;
  const scurvePanelId = `${baseId}-panel-scurve`;

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    let nextTab: ChartTab | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      nextTab = activeTab === "monthly" ? "scurve" : "monthly";
    } else if (e.key === "Home") {
      nextTab = "monthly";
    } else if (e.key === "End") {
      nextTab = "scurve";
    }
    if (nextTab !== null) {
      e.preventDefault();
      setActiveTab(nextTab);
      const targetId = nextTab === "monthly" ? monthlyTabId : scurveTabId;
      document.getElementById(targetId)?.focus();
    }
  };

  return (
    <div className="grid min-w-0 gap-3">
      {/* Barra de controle segmentado */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold">
          {activeTab === "monthly" ? "Gasto por mês" : "Curva S acumulada"}
        </h2>

        <div
          aria-label="Modo de visualização dos gastos"
          className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] p-0.5"
          role="tablist"
        >
          <button
            aria-controls={monthlyPanelId}
            aria-selected={activeTab === "monthly"}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs sm:text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--focus)] ${
              activeTab === "monthly"
                ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--text)]"
            }`}
            id={monthlyTabId}
            onClick={() => setActiveTab("monthly")}
            onKeyDown={handleKeyDown}
            role="tab"
            tabIndex={activeTab === "monthly" ? 0 : -1}
            type="button"
          >
            <BarChart3 aria-hidden="true" size={15} />
            <span>Gasto mensal</span>
          </button>

          <button
            aria-controls={scurvePanelId}
            aria-selected={activeTab === "scurve"}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs sm:text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--focus)] ${
              activeTab === "scurve"
                ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--text)]"
            }`}
            id={scurveTabId}
            onClick={() => setActiveTab("scurve")}
            onKeyDown={handleKeyDown}
            role="tab"
            tabIndex={activeTab === "scurve" ? 0 : -1}
            type="button"
          >
            <TrendingUp aria-hidden="true" size={15} />
            <span>Curva S</span>
          </button>
        </div>
      </div>

      {/* Painéis de Conteúdo */}
      <div
        aria-labelledby={monthlyTabId}
        hidden={activeTab !== "monthly"}
        id={monthlyPanelId}
        role="tabpanel"
      >
        <MonthChart hideTitle months={months} />
      </div>

      <div
        aria-labelledby={scurveTabId}
        hidden={activeTab !== "scurve"}
        id={scurvePanelId}
        role="tabpanel"
      >
        {activeTab === "scurve" ? <SCurveChart summary={scurveData} workId={workId} /> : null}
      </div>
    </div>
  );
}
