import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge, EmptyState, LoadError, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL, formatDateBR, formatMonthBR, todayISO } from "@/lib/format";
import { BudgetAlert } from "@/modules/dashboard/budget-alert";
import { budgetPercent } from "@/modules/dashboard/budget-alerts";
import { LauncherHome } from "@/modules/dashboard/launcher-home";
import { WorkChartsTabs } from "@/modules/dashboard/work-charts";
import { buildSCurveData } from "@/modules/dashboard/s-curve";
import { projectFinalCost } from "@/modules/dashboard/projection";
import { criticalForecasts, OverrunCard } from "@/modules/dashboard/overrun-card";
import { forecastCategoriesFromSummary } from "@/modules/dashboard/overrun";
import { PayablesCard, ProjectionCard } from "@/modules/dashboard/summary-cards";
import { monthSeries } from "@/modules/expenses/totals";
import { inviteAcceptedNotice } from "@/modules/sharing/invite";
import { loadWorkSummary } from "@/modules/works/summary";
import { WorkSettings } from "@/modules/works/work-settings";
import styles from "./summary.module.css";

export const metadata = { title: "Resumo da obra" };

export default async function WorkSummaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ workId: string }>;
  searchParams: Promise<{ convite?: string }>;
}) {
  const { workId } = await params;
  const { convite } = await searchParams;
  const today = todayISO();
  const { db, work, role, categoryMonths = null, data: [categoriesResult, monthsResult, payables, members, invites, publicLinks] } = await loadWorkSummary(workId, today);
  if (role === "launcher") return <LauncherHome accepted={convite === "aceito"} db={db} work={work} />;
  const isOwner = role === "owner";
  // a failed read must not render as R$ 0,00 or an empty budget
  const loadFailed = Boolean(categoriesResult.error || monthsResult.error);
  const categories = categoriesResult.data ?? [];
  const monthRows = monthsResult.data ?? [];
  const history = monthRows.flatMap((row) => (row.month ? [{ month: row.month, spent_cents: row.spent_cents ?? 0 }] : []));
  // noon UTC of the São Paulo date: the month matches "today" even between 21h and midnight BRT
  const months = monthSeries(history, new Date(`${today}T12:00:00Z`));
  const sum = (pick: (row: (typeof monthRows)[number]) => number | null) => monthRows.reduce((acc, row) => acc + (pick(row) ?? 0), 0);
  const total = sum((row) => row.spent_cents);
  const paid = sum((row) => row.paid_cents);
  const pending = sum((row) => row.pending_cents);
  const currentMonth = months[months.length - 1].spentCents;
  const budget = categories.reduce((acc, c) => acc + (c.planned_cents ?? 0), 0);
  const budgetUsage = budget > 0 ? budgetPercent(budget, total) : 0;
  const overBudget = budget > 0 && total > budget;
  const projection = projectFinalCost({
    spentCents: total,
    months: history.map((m) => ({ month: m.month, spentCents: m.spent_cents })),
    today,
    expectedEndOn: work.expected_end_on,
  });

  const forecasts = !loadFailed
    ? forecastCategoriesFromSummary(categories, monthRows, { today, expectedEndOn: work.expected_end_on }, categoryMonths)
    : null;
  const scurveData = !loadFailed ? buildSCurveData({ history, budgetCents: budget, expectedEndOn: work.expected_end_on, today })
    : null;

  // Obra sem nenhuma despesa: em vez de telas de zeros, o próximo passo. O orçamento já definido continua à mostra.
  const empty = !loadFailed && monthRows.length === 0 && payables?.count === 0 && budget === 0;

  return (
    <div className={styles.summary}>
      <div className="ui-page-header">
        <div>
          <h1 className="ui-page-title">{work.name}</h1>
          <p className="ui-page-description">
            {work.expected_end_on ? <>Previsão de término em <NumericText>{formatDateBR(work.expected_end_on)}</NumericText>.</> : "Gastos, contas a pagar e orçamento desta obra."}
          </p>
          {isOwner ? null : <p className="mt-2"><Badge variant="info">Compartilhada · somente leitura</Badge></p>}
        </div>
        {isOwner && work.status === "active" ? (
          <div className="ui-page-actions desktop-only">
            <Link className="ui-button ui-button-primary" href={`/obras/${work.id}/despesas/nova`}>
              <Plus aria-hidden="true" size={18} />
              <span>Nova despesa</span>
            </Link>
          </div>
        ) : null}
      </div>

      {convite === "aceito" && !isOwner ? (
        <p className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 text-sm font-medium" role="status">{inviteAcceptedNotice("viewer")}</p>
      ) : null}

      {loadFailed ? (
        <LoadError>Não foi possível carregar os totais da obra.</LoadError>
      ) : empty ? (
        <EmptyState
          action={isOwner && work.status === "active" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link className="ui-button ui-button-primary" href={`/obras/${work.id}/despesas/nova`}>
                <Plus aria-hidden="true" size={18} />
                <span>Lançar primeira despesa</span>
              </Link>
              <Link className="ui-button ui-button-secondary" href={`/obras/${work.id}/orcamento`}>Definir orçamento</Link>
            </div>
          ) : undefined}
          description={isOwner && work.status === "active" ? "Os totais, as contas a pagar e os gráficos aparecem aqui depois do primeiro lançamento." : "Ainda não há gastos nesta obra."}
          title="Nenhuma despesa ainda"
        />
      ) : (
        <section aria-label="Resumo financeiro" className={styles.hero}>
          <div className={styles.heroTotal}>
            <p className={styles.heroLabel}>Gasto total</p>
            <p className={styles.heroValue}><NumericText>{formatBRL(total)}</NumericText></p>
            {total > 0 ? (
              <div aria-hidden="true" className={styles.splitBar}>
                <span className={styles.splitPaid} style={{ width: `${(paid * 100) / total}%` }} />
                <span className={styles.splitPending} style={{ width: `${(pending * 100) / total}%` }} />
              </div>
            ) : null}
            <p className={styles.heroBreakdown}>
              <span>Pago <NumericText>{formatBRL(paid)}</NumericText></span>
              <span>A pagar <NumericText>{formatBRL(pending)}</NumericText></span>
            </p>
          </div>
          <div className={styles.heroAside}>
            <div className={styles.heroMonth}>
              <p className={styles.heroLabel}>Gasto neste mês</p>
              <p className={styles.heroMonthValue}><NumericText>{formatBRL(currentMonth)}</NumericText></p>
              <p className={styles.heroPeriod}>{formatMonthBR(months[months.length - 1].month)}</p>
            </div>
            <div className={styles.heroBudget}>
              <p className={styles.heroLabel}>Orçamento</p>
              {budget > 0 ? (
                <>
                  <p className={styles.budgetValue}><NumericText>{formatBRL(budget)}</NumericText></p>
                  <progress
                    aria-label={`${budgetUsage}% do orçamento previsto`}
                    className="budget-progress"
                    data-over={overBudget || undefined}
                    max={100}
                    value={Math.max(0, Math.min(100, budgetUsage))}
                  />
                  <p className={styles.budgetMeta} data-over={overBudget || undefined}>
                    {budgetUsage}% usado · {overBudget ? `${formatBRL(total - budget)} acima` : `${formatBRL(budget - total)} disponível`}
                  </p>
                </>
              ) : (
                <>
                  <p className={styles.budgetEmpty}>Nenhum valor previsto ainda.</p>
                  <Link className={styles.budgetAction} href={`/obras/${work.id}/orcamento`}>Definir orçamento</Link>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {empty ? null : <PayablesCard payables={payables} workId={work.id} />}

      {!loadFailed && !empty && scurveData ? <div className={styles.monthly}><WorkChartsTabs months={months} scurveData={scurveData} workId={work.id} /></div> : null}

      {loadFailed || empty ? null : (
        <div className="grid gap-2">
        <Table caption="Previsto e gasto por categoria" className="data-table-stack summary-categories">
          <TableHead>
            <TableRow>
              <TableHeader>Categoria</TableHeader>
              <TableHeader numeric>Previsto</TableHeader>
              <TableHeader numeric>Gasto</TableHeader>
              <TableHeader>Progresso</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {categories.map((category) => {
              const planned = category.planned_cents ?? 0;
              const spent = category.spent_cents ?? 0;
              const shown = planned > 0 ? budgetPercent(planned, spent) : 0;
              const percent = Math.max(0, Math.min(100, shown));
              const over = planned > 0 && spent > planned;
              return (
                <TableRow data-unused={(planned === 0 && spent === 0) || undefined} key={category.category_id}>
                  <TableCell label="Categoria">
                    <span className="category-name">
                      {category.name}
                      <BudgetAlert plannedCents={planned} spentCents={spent} />
                    </span>
                  </TableCell>
                  <TableCell label="Previsto" numeric>{formatBRL(planned)}</TableCell>
                  <TableCell label="Gasto" numeric>{formatBRL(spent)}</TableCell>
                  <TableCell label="Progresso" wide>
                    {planned > 0 ? (
                      <progress aria-label={`${category.name}: ${shown}% do previsto`} className="budget-progress" data-over={over || undefined} max={100} value={percent} />
                    ) : (
                      <span className="text-sm text-[var(--muted)]">Sem previsão</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <Link className="ui-button ui-button-quiet justify-self-start lg:hidden!" href={`/obras/${work.id}/orcamento`}>Ver orçamento por categoria</Link>
        </div>
      )}

      {!loadFailed && projection && work.expected_end_on ? (
        <ProjectionCard budgetCents={budget} critical={criticalForecasts(forecasts)} expectedEndOn={work.expected_end_on} projection={projection} />
      ) : !loadFailed ? (
        <OverrunCard forecasts={forecasts} />
      ) : null}

      {isOwner ? (
        <>
          {/* Independent load failures stay visible even while owner controls are collapsed. */}
          {members?.ok === false ? <LoadError role="status">Não foi possível carregar pessoas com acesso.</LoadError> : null}
          {invites?.ok === false ? <LoadError role="status">Não foi possível carregar convites.</LoadError> : null}
          {publicLinks?.ok === false ? <LoadError role="status">Não foi possível carregar links públicos.</LoadError> : null}
          <details className={styles.settings}>
            <summary>Ajustes da obra</summary>
            <WorkSettings
              archived={work.status === "archived"}
              expectedEndOn={work.expected_end_on}
              invites={invites?.ok ? invites.data : []}
              members={members?.ok ? members.data : []}
              name={work.name}
              publicLinks={publicLinks?.ok ? publicLinks.data : []}
              membersLoadFailed={members?.ok === false} invitesLoadFailed={invites?.ok === false} publicLinksLoadFailed={publicLinks?.ok === false}
              workId={work.id}
            />
          </details>
        </>
      ) : null}
    </div>
  );
}
