"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { centsForChart, formatCents } from "./format";
import type { FinancialSummary } from "./summary";

const colors = ["#0071bc", "#283a49", "#0284c7", "#6b727a", "#0369a1", "#475569", "#024978", "#64748b", "#38bdf8", "#334155"];

function visualMoney(value: number): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(value);
}

export function DashboardCharts({ summary }: { summary: FinancialSummary }) {
  const monthly = summary.monthly.map((row) => ({
    ...row,
    recognized: centsForChart(row.recognizedCents),
    paid: centsForChart(row.paidCents),
  }));
  const categories = summary.categories.map((row) => ({
    ...row,
    recognized: centsForChart(row.recognizedCents),
  }));
  const chartSafe = monthly.every((row) => row.recognized !== null && row.paid !== null)
    && categories.every((row) => row.recognized !== null);

  if (!chartSafe) {
    return (
      <p className="dashboard-chart-note" role="status">
        Um total excede a faixa segura para desenho do gráfico. Os indicadores e valores detalhados continuam exatos.
      </p>
    );
  }

  return (
    <div className="dashboard-chart-grid">
      <section aria-label="Custos reconhecidos e valores liquidados por mês" className="dashboard-panel">
        <div className="dashboard-panel-heading">
          <div>
            <h2>Ritmo financeiro</h2>
            <p>Competência de custo e liquidação de obrigações</p>
          </div>
          <span className="dashboard-period">12 meses</span>
        </div>
        <div className="dashboard-chart" role="img" aria-label="Gráfico dos últimos doze meses. A tabela abaixo contém os valores exatos.">
          <ResponsiveContainer height="100%" width="100%">
            <LineChart data={monthly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="var(--line)" strokeDasharray="3 5" vertical={false} />
              <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
              <YAxis tickFormatter={visualMoney} tickLine={false} axisLine={false} width={52} tick={{ fill: "var(--muted)", fontSize: 11 }} />
              <Tooltip content={({ active, payload }) => {
                const point = payload?.[0]?.payload as (typeof monthly)[number] | undefined;
                if (!active || !point) return null;
                return (
                  <div className="dashboard-tooltip">
                    <strong>{point.month}</strong>
                    <span>Custo reconhecido: {formatCents(point.recognizedCents)}</span>
                    <span>Obrigações liquidadas: {formatCents(point.paidCents)}</span>
                  </div>
                );
              }} />
              <Legend />
              <Line dataKey="recognized" name="Custo reconhecido" stroke="#0071bc" strokeWidth={2.5} dot={{ r: 2.5 }} activeDot={{ r: 4 }} />
              <Line dataKey="paid" name="Obrigações liquidadas" stroke="#283a49" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <details className="dashboard-chart-details">
          <summary>Ver valores exatos por mês</summary>
          <div className="overflow-x-auto">
            <table className="data-table w-full text-sm">
              <thead><tr><th>Mês</th><th data-numeric="true">Custo reconhecido</th><th data-numeric="true">Obrigações liquidadas</th></tr></thead>
              <tbody>{summary.monthly.map((row) => (
                <tr key={row.month}><th scope="row" data-label="Mês">{row.month}</th><td data-label="Custo reconhecido" data-numeric="true">{formatCents(row.recognizedCents)}</td><td data-label="Obrigações liquidadas" data-numeric="true">{formatCents(row.paidCents)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </details>
      </section>

      <section aria-label="Custos reconhecidos por categoria" className="dashboard-panel">
        <div className="dashboard-panel-heading">
          <div><h2>Por categoria</h2><p>Custo líquido reconhecido</p></div>
        </div>
        {categories.length === 0 ? (
          <div className="dashboard-chart-empty">As categorias ganham valores conforme a obra avança.</div>
        ) : (
          <div className="dashboard-chart dashboard-chart-compact" role="img" aria-label="Gráfico das principais categorias. A lista abaixo contém valores exatos.">
            <ResponsiveContainer height="100%" width="100%">
              <BarChart data={categories} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 4 }}>
                <CartesianGrid stroke="var(--line)" strokeDasharray="3 5" horizontal={false} />
                <XAxis type="number" tickFormatter={visualMoney} tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 10 }} />
                <YAxis type="category" dataKey="name" width={104} tickLine={false} axisLine={false} tick={{ fill: "var(--text)", fontSize: 11 }} />
                <Tooltip content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as (typeof categories)[number] | undefined;
                  if (!active || !point) return null;
                  return <div className="dashboard-tooltip"><strong>{point.name}</strong><span>{formatCents(point.recognizedCents)}</span></div>;
                }} />
                <Bar dataKey="recognized" name="Custo reconhecido" radius={[0, 5, 5, 0]}>
                  {categories.map((category, index) => <Cell fill={colors[index % colors.length]} key={category.id} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        {categories.length > 0 ? (
          <ul className="dashboard-category-list">
            {summary.categories.map((category, index) => (
              <li key={category.id}><span><i aria-hidden="true" style={{ backgroundColor: colors[index % colors.length] }} />{category.name}</span><strong>{formatCents(category.recognizedCents)}</strong></li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
