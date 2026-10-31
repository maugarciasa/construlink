import Link from "next/link";
import { Plus } from "lucide-react";
import { Badge, NumericText, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { formatBRL, todayISO } from "@/lib/format";
import { BudgetAlert } from "@/modules/dashboard/budget-alert";
import { budgetPercent } from "@/modules/dashboard/budget-alerts";
import { LauncherHome } from "@/modules/dashboard/launcher-home";
import { MonthChart } from "@/modules/dashboard/month-chart";
import { projectFinalCost } from "@/modules/dashboard/projection";
import { OverrunCard } from "@/modules/dashboard/overrun-card";
import { forecastCategoriesFromSummary } from "@/modules/dashboard/overrun";
import { PayablesCard, ProjectionCard, StatCard } from "@/modules/dashboard/summary-cards";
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
  const { db, work, role, data: [categoriesResult, monthsResult, payables, members, invites, publicLinks] } = await loadWorkSummary(workId, today);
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
  const projection = projectFinalCost({
    spentCents: total,
    months: history.map((m) => ({ month: m.month, spentCents: m.spent_cents })),
    today,
    expectedEndOn: work.expected_end_on,
  });

  const forecasts = !loadFailed
    ? forecastCategoriesFromSummary(categories, monthRows, { today, expectedEndOn: work.expected_end_on })
    : null;

  return (
    <div className={styles.summary}>
      <div className="ui-page-header">
        <div>
          <p className="ui-page-eyebrow">Resumo</p>
          <h1 className="ui-page-title">{work.name}</h1>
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
        <p className="field-error" role="alert">Não foi possível carregar os totais da obra. Recarregue a página.</p>
      ) : (
        <div className={styles.totals}>
          <StatCard cents={total} label="Gasto total">
            <p className="stat-sub">
              <span>Pago <NumericText>{formatBRL(paid)}</NumericText></span>
              <span>A pagar <NumericText>{formatBRL(pending)}</NumericText></span>
            </p>
          </StatCard>
          <StatCard cents={currentMonth} label="Gasto neste mês" />
        </div>
      )}

      <PayablesCard payables={payables} workId={work.id} />

      {!loadFailed ? <div className={styles.monthly}><MonthChart months={months} /></div> : null}

      {loadFailed ? null : (
        <>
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
              const percent = Math.min(100, shown);
              const over = planned > 0 && spent > planned;
              return (
                <TableRow key={category.category_id}>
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

        </>
      )}

      {!loadFailed && projection && work.expected_end_on ? (
        <ProjectionCard budgetCents={budget} expectedEndOn={work.expected_end_on} projection={projection} />
      ) : null}
      {!loadFailed ? (
        <OverrunCard forecasts={forecasts} />
      ) : null}

      {isOwner ? (
        <>
          {/* Independent load failures stay visible even while owner controls are collapsed. */}
          {members?.ok === false ? <p className="field-error" role="status">Não foi possível carregar pessoas com acesso. Recarregue a página.</p> : null}
          {invites?.ok === false ? <p className="field-error" role="status">Não foi possível carregar convites. Recarregue a página.</p> : null}
          {publicLinks?.ok === false ? <p className="field-error" role="status">Não foi possível carregar links públicos. Recarregue a página.</p> : null}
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
