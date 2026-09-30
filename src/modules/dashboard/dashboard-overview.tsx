import Link from "next/link";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Building2, CalendarClock, CircleDollarSign, FileText, HardHat, Wallet } from "lucide-react";
import { formatCents, formatCivilDate } from "./format";
import { DashboardCharts } from "./dashboard-charts";
import type { FinancialSummary } from "./summary";

const domainLabels = {
  construction: "Construção",
  land: "Terreno",
  documentation: "Documentação",
  financing: "Financiamento",
  other: "Outros",
} as const;

const eventLabels: Record<FinancialSummary["recent"][number]["type"], string> = {
  record_expense: "Despesa registrada",
  confirm_commitment: "Compromisso assumido",
  create_obligation: "Conta criada",
  recognize: "Custo reconhecido",
  pay: "Pagamento realizado",
  advance: "Adiantamento",
  apply_credit: "Crédito aplicado",
  adjust: "Ajuste financeiro",
  cancel: "Saldo cancelado",
  return: "Devolução registrada",
  refund: "Devolução recebida",
  reverse: "Estorno registrado",
  transfer: "Transferência entre contas",
  fund: "Recurso recebido",
  draw_loan: "Empréstimo liberado",
  repay_loan: "Parcela de financiamento paga",
};

function Metric({ label, value, detail, tone = "neutral", icon }: {
  label: string;
  value: string;
  detail: string;
  tone?: "neutral" | "positive" | "warning";
  icon: React.ReactNode;
}) {
  return (
    <article className={`dashboard-metric dashboard-metric-${tone}`}>
      <div className="dashboard-metric-heading"><span>{label}</span><i aria-hidden="true">{icon}</i></div>
      <p className="dashboard-metric-value">{value}</p>
      <p className="dashboard-metric-detail">{detail}</p>
    </article>
  );
}

function EmptyPanel({ title, copy }: { title: string; copy: string }) {
  return <div className="dashboard-empty"><span className="dashboard-empty-mark" aria-hidden="true"><Building2 size={21} /></span><h3>{title}</h3><p>{copy}</p></div>;
}

export function DashboardOverview({ workId, workName, summary }: { workId: string; workName: string; summary: FinancialSummary }) {
  const overdue = summary.alerts.overdueInstallments > 0;
  const hasFinancialActivity = summary.recent.length > 0;

  return (
    <div className="dashboard-page">
      <header className="dashboard-welcome">
        <div>
          <p className="dashboard-eyebrow">Painel financeiro</p>
          <h1>{workName}</h1>
          <p className="dashboard-welcome-copy">Acompanhe o que já virou custo, o que ainda falta pagar e os recursos disponíveis.</p>
        </div>
        <div className="dashboard-actions">
          <Link className="dashboard-primary-action" href={`/obras/${workId}/financeiro/novo`}>Registrar despesa <ArrowDownRight aria-hidden="true" size={17} /></Link>
          <Link className="dashboard-secondary-action" href={`/obras/${workId}/orcamento`}>Ver orçamento</Link>
        </div>
      </header>

      {overdue || summary.alerts.cashShortfallNext30DaysCents !== "0" || summary.alerts.constructionOverBudget ? (
        <section aria-label="Alertas da obra" className="dashboard-alerts">
          <h2><AlertTriangle aria-hidden="true" size={17} /> Atenção necessária</h2>
          <ul>
            {overdue ? <li><strong>{summary.alerts.overdueInstallments} conta(s) vencida(s)</strong>, somando {formatCents(summary.alerts.overdueCents)}.</li> : null}
            {summary.alerts.cashShortfallNext30DaysCents !== "0" ? <li>Há uma diferença de {formatCents(summary.alerts.cashShortfallNext30DaysCents)} entre o saldo em caixa e as contas dos próximos 30 dias.</li> : null}
            {summary.alerts.constructionOverBudget ? <li>O custo reconhecido da construção já supera o orçamento vigente em {formatCents(summary.budgetVarianceConstructionCents ?? "0")}.</li> : null}
          </ul>
        </section>
      ) : null}

      <section aria-label="Indicadores financeiros" className="dashboard-metrics">
        <Metric label="Orçamento inicial" value={summary.budgetInitial ? formatCents(summary.budgetInitial.construction) : "Não definido"} detail="Construção, sem terreno e taxas" icon={<Building2 size={17} />} />
        <Metric label="Orçamento vigente" value={summary.budgetCurrent ? formatCents(summary.budgetCurrent.construction) : "Não definido"} detail="Construção, versão atual" icon={<CircleDollarSign size={17} />} />
        <Metric label="Custo realizado" value={formatCents(summary.recognized.construction)} detail="Materiais recebidos e serviços aceitos" tone="positive" icon={<HardHat size={17} />} />
        <Metric label="Obrigações liquidadas" value={formatCents(summary.paidCents)} detail="Pagamentos alocados, sem contar crédito aplicado" icon={<ArrowUpRight size={17} />} />
        <Metric label="Total a pagar" value={formatCents(summary.payableCents)} detail={overdue ? `${summary.alerts.overdueInstallments} conta(s) vencida(s)` : "Saldo aberto das parcelas"} tone={overdue ? "warning" : "neutral"} icon={<CalendarClock size={17} />} />
        <Metric label="Compromisso em aberto" value={formatCents(summary.commitmentOpen.construction)} detail="Parte da construção ainda não reconhecida" icon={<FileText size={17} />} />
        <Metric label="Saldo financeiro" value={formatCents(summary.cashBalanceCents)} detail="Saldo líquido das contas cadastradas" icon={<Wallet size={17} />} />
        <Metric label="Estimativa final" value={summary.estimatedFinalConstructionCents === null ? "Ainda sem base" : formatCents(summary.estimatedFinalConstructionCents)} detail={summary.forecastStatus === "complete" ? "Projeção revisada e completa" : summary.forecastStatus === "stale" ? "Revisão desatualizada" : "Projeção parcial; restante ainda não totalmente estimado"} tone={summary.forecastStatus === "stale" ? "warning" : "neutral"} icon={<CircleDollarSign size={17} />} />
      </section>

      <section aria-label="Variação do orçamento de construção" className="dashboard-budget-strip">
        <div><span>Variação realizada</span><strong>{summary.budgetVarianceConstructionCents === null ? "Orçamento não definido" : formatCents(summary.budgetVarianceConstructionCents)}</strong><small>Positivo indica custo acima do orçamento; negativo indica valor ainda não realizado.</small></div>
        <div><span>Variação estimada final</span><strong>{summary.estimatedFinalVarianceConstructionCents === null ? "Sem projeção comparável" : formatCents(summary.estimatedFinalVarianceConstructionCents)}</strong><small>Estimativa final menos orçamento vigente; positiva indica previsão acima do orçamento.</small></div>
        <div><span>Contas dos próximos 30 dias</span><strong>{formatCents(summary.alerts.next30DaysCents)}</strong><small>Valores líquidos das parcelas e ajustes já registrados.</small></div>
        <div><span>Crédito de fornecedor disponível</span><strong>{formatCents(summary.availableSupplierCreditCents)}</strong><small>Crédito aceito e ainda não usado nem devolvido.</small></div>
      </section>

      <DashboardCharts summary={summary} />

      <section aria-label="Investimento consolidado por finalidade" className="dashboard-panel">
        <div className="dashboard-panel-heading"><div><h2>Investimento por finalidade</h2><p>Custos reconhecidos e compromissos separados por natureza</p></div></div>
        <div className="overflow-x-auto">
          <table className="data-table w-full text-sm">
            <thead><tr><th>Finalidade</th><th data-numeric="true">Reconhecido</th><th data-numeric="true">Compromisso aberto</th><th data-numeric="true">Orçamento vigente</th></tr></thead>
            <tbody>{Object.entries(domainLabels).map(([domain, label]) => (
              <tr key={domain}><th scope="row" data-label="Finalidade">{label}</th><td data-label="Reconhecido" data-numeric="true">{formatCents(summary.recognized[domain as keyof typeof domainLabels])}</td><td data-label="Compromisso aberto" data-numeric="true">{formatCents(summary.commitmentOpen[domain as keyof typeof domainLabels])}</td><td data-label="Orçamento vigente" data-numeric="true">{summary.budgetCurrent ? formatCents(summary.budgetCurrent[domain as keyof typeof domainLabels]) : "—"}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <p className="dashboard-footnote">O financiamento recebido é uma fonte de recursos. O principal devido ao banco, {formatCents(summary.loanPrincipalOutstandingCents)}, aparece separado dos custos da construção.</p>
      </section>

      <div className="dashboard-lower-grid">
        <section aria-label="Contas a vencer" className="dashboard-panel">
          <div className="dashboard-panel-heading"><div><h2>Contas a pagar</h2><p>Vencidas e nos próximos 30 dias</p></div><Link href={`/obras/${workId}/financeiro?visao=contas`}>Ver financeiro</Link></div>
          {summary.upcoming.length === 0 ? <EmptyPanel title="Sem contas próximas" copy="Parcelas abertas aparecerão aqui quando forem cadastradas." /> : (
            <ul className="dashboard-list">
              {summary.upcoming.map((item) => <li key={item.installmentId}>
                <div><span className={item.dueOn < summary.asOf ? "dashboard-overdue-date" : "dashboard-list-date"}>{formatCivilDate(item.dueOn)}</span><strong>{item.description}</strong><small>{item.counterparty} · {item.obligationType === "loan_principal" ? "Principal de financiamento" : item.obligationType === "loan_fee" ? "Encargo de financiamento" : "Parcela"}</small></div>
                <b>{formatCents(item.remainingCents)}</b>
              </li>)}
            </ul>
          )}
        </section>

        <section aria-label="Últimas movimentações" className="dashboard-panel">
          <div className="dashboard-panel-heading"><div><h2>Últimas movimentações</h2><p>Registro por data do fato e autoria preservada no histórico</p></div><Link href={`/obras/${workId}/financeiro?visao=historico`}>Abrir histórico</Link></div>
          {!hasFinancialActivity ? <EmptyPanel title="Sua obra começa por aqui" copy="Cadastre o orçamento e registre a primeira compra para formar o histórico financeiro." /> : (
            <ul className="dashboard-list dashboard-recent-list">
              {summary.recent.map((event) => <li key={event.id}>
                <div><span className="dashboard-list-date">{formatCivilDate(event.occurredOn)}</span><strong>{eventLabels[event.type]}</strong><small>{event.reason}</small></div>
                <ArrowUpRight aria-hidden="true" size={16} />
              </li>)}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
