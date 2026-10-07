import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatCents, formatCivilDate } from "@/modules/dashboard/format";
import { fetchFinancialActivity, fetchFinancialAccounts, fetchFinancialPayables, financialActivityFiltersSchema } from "@/modules/finance/activity";
import { PayablePaymentForm } from "@/modules/finance/components/daily-workflows";
import "@/modules/finance/finance.css";

type SearchParams = Record<string, string | string[] | undefined>;
type PageProps = { params: Promise<{ workId: string }>; searchParams: Promise<SearchParams> };

function civilToday(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (key: string) => parts.find((item) => item.type === key)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function eventLabel(type: string) {
  const labels: Record<string, string> = {
    record_expense: "Despesa", confirm_commitment: "Compromisso", create_obligation: "Obrigação",
    recognize: "Recebimento", pay: "Pagamento", advance: "Adiantamento", apply_credit: "Crédito aplicado",
    adjust: "Ajuste", cancel: "Cancelamento", return: "Devolução", refund: "Reembolso", reverse: "Estorno",
    transfer: "Transferência", fund: "Aporte", draw_loan: "Liberação de financiamento", repay_loan: "Amortização",
  };
  return labels[type] ?? "Movimentação";
}

function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="finance-empty"><strong>{title}</strong><p>{children}</p></div>;
}

export default async function FinancePage({ params, searchParams }: PageProps) {
  const [{ workId }, query] = await Promise.all([params, searchParams]);
  const supabase = await createSupabaseServerClient();
  const { data: work, error: workError } = await supabase.from("works").select("id,name,timezone").eq("id", workId).maybeSingle();
  if (workError || !work) notFound();

  const rawFilters = {
    from: first(query.from) || undefined,
    to: first(query.to) || undefined,
    counterpartyId: first(query.counterpartyId) || undefined,
    categoryId: first(query.categoryId) || undefined,
    stageId: first(query.stageId) || undefined,
    environmentId: first(query.environmentId) || undefined,
    status: first(query.status) || "all",
    limit: first(query.limit) || "50",
    offset: first(query.offset) || "0",
  };
  const filtersResult = financialActivityFiltersSchema.safeParse(rawFilters);
  if (!filtersResult.success) {
    return <section className="finance-page" role="alert"><h1>Filtros inválidos</h1><p>Revise as datas, as dimensões e a paginação antes de consultar.</p></section>;
  }
  const filters = filtersResult.data;
  const view = first(query.visao) === "contas" ? "contas" : "historico";
  const [accountsResult, counterpartiesResult, categoriesResult, stagesResult, environmentsResult] = await Promise.all([
    fetchFinancialAccounts(supabase, workId),
    supabase.from("counterparties").select("id,name").eq("work_id", workId).is("archived_at", null).order("name"),
    supabase.from("categories").select("id,name").eq("work_id", workId).is("archived_at", null).order("sort_order"),
    supabase.from("stages").select("id,name").eq("work_id", workId).is("archived_at", null).order("sort_order"),
    supabase.from("environments").select("id,name").eq("work_id", workId).is("archived_at", null).order("sort_order"),
  ]);
  if (counterpartiesResult.error || categoriesResult.error || stagesResult.error || environmentsResult.error) {
    return <section className="finance-page" role="alert"><h1>Financeiro indisponível</h1><p>Não foi possível carregar as dimensões da obra. Seus lançamentos não foram alterados.</p></section>;
  }

  let rows;
  try {
    rows = view === "contas"
      ? await fetchFinancialPayables(supabase, workId, filters)
      : await fetchFinancialActivity(supabase, workId, filters);
  } catch {
    return <section className="finance-page" role="alert"><h1>Financeiro indisponível</h1><p>Não foi possível consultar o histórico financeiro agora.</p></section>;
  }
  const today = civilToday(work.timezone);
  const href = (nextOffset: number) => {
    const params = new URLSearchParams();
    params.set("visao", view);
    for (const key of ["from", "to", "counterpartyId", "categoryId", "stageId", "environmentId", "status"]) {
      const val = first(query[key]);
      if (val) params.set(key, val);
    }
    params.set("limit", String(filters.limit));
    params.set("offset", String(nextOffset));
    return `/obras/${workId}/financeiro?${params.toString()}`;
  };

  return (
    <div className="finance-page">
      <nav aria-label="Navegação da obra" className="finance-breadcrumb"><Link href={`/obras/${workId}`}>{work.name}</Link><span aria-hidden="true">/</span><span aria-current="page">Financeiro</span></nav>
      <header className="finance-page-header">
        <div><span className="finance-eyebrow">Obra · {work.name}</span><h1>Financeiro</h1><p>Consulte obrigações e eventos sem misturar custo reconhecido com dinheiro que entrou ou saiu da conta.</p></div>
        <div className="flex flex-wrap gap-2">
          <a className="ui-button ui-button-secondary" href={`/api/obras/${workId}/export`}>Exportar dados da obra</a>
          <Link className="ui-button ui-button-primary" href={`/obras/${workId}/financeiro/novo`}>Registrar despesa</Link>
        </div>
      </header>
      <nav aria-label="Visões financeiras" className="finance-tabs">
        <Link aria-current={view === "historico" ? "page" : undefined} className="finance-tab" href={`/obras/${workId}/financeiro?visao=historico`}>Histórico</Link>
        <Link aria-current={view === "contas" ? "page" : undefined} className="finance-tab" href={`/obras/${workId}/financeiro?visao=contas`}>Contas a pagar</Link>
        <Link className="finance-tab" href={`/obras/${workId}/financeiro/contas`}>Contas e aportes</Link>
        <Link className="finance-tab" href={`/obras/${workId}/orcamento`}>Orçamento</Link>
        <Link className="finance-tab" href={`/obras/${workId}/relatorios`}>Relatórios</Link>
      </nav>
      <form className="finance-filters" method="get">
        <input name="visao" type="hidden" value={view} />
        <label className="finance-field"><span>De</span><input className="ui-input" defaultValue={filters.from} name="from" type="date" /></label>
        <label className="finance-field"><span>Até</span><input className="ui-input" defaultValue={filters.to} name="to" type="date" /></label>
        <label className="finance-field"><span>Fornecedor ou profissional</span><select className="ui-input" defaultValue={filters.counterpartyId ?? ""} name="counterpartyId"><option value="">Todos</option>{(counterpartiesResult.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label className="finance-field"><span>Categoria</span><select className="ui-input" defaultValue={filters.categoryId ?? ""} name="categoryId"><option value="">Todas</option>{(categoriesResult.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label className="finance-field"><span>Etapa</span><select className="ui-input" defaultValue={filters.stageId ?? ""} name="stageId"><option value="">Todas</option>{(stagesResult.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label className="finance-field"><span>Ambiente</span><select className="ui-input" defaultValue={filters.environmentId ?? ""} name="environmentId"><option value="">Todos</option>{(environmentsResult.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        {view === "contas" ? <label className="finance-field"><span>Estado</span><select className="ui-input" defaultValue={filters.status} name="status"><option value="all">Todas</option><option value="open">Em aberto</option><option value="overdue">Vencidas</option><option value="paid">Quitadas</option></select></label> : null}
        <input name="limit" type="hidden" value={filters.limit} />
        <button className="ui-button ui-button-secondary" type="submit">Aplicar filtros</button>
      </form>
      {view === "contas" ? (
        <section aria-labelledby="payables-title" className="finance-page">
          <div><span className="finance-eyebrow">Vencimentos registrados</span><h2 id="payables-title">Contas a pagar</h2></div>
          {rows.length ? (
            <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Vencimento</th><th>Obrigação</th><th>Fornecedor</th><th>Valor original</th><th>Liquidado</th><th>Saldo</th><th>Estado e ação</th></tr></thead><tbody>
              {rows.map((row) => {
                if (!("installmentId" in row)) return null;
                const effectiveCents = BigInt(row.originalCents) + BigInt(row.adjustedCents);
                const isCancelled = effectiveCents <= BigInt(0) && BigInt(row.settledCents) === BigInt(0);
                const statusLabel = isCancelled
                  ? "Cancelada"
                  : row.status === "overdue"
                    ? "Vencida"
                    : row.status === "paid"
                      ? "Quitada"
                      : "Em aberto";
                return <tr key={row.installmentId}>
                  <td data-label="Vencimento">{formatCivilDate(row.dueOn)}</td>
                  <td data-label="Obrigação"><div className="finance-description"><strong>{row.description}</strong><span>Parcela · {row.installmentId.slice(0, 8)}</span></div></td>
                  <td data-label="Fornecedor">{row.counterparty}</td>
                  <td data-label="Valor original">{formatCents(effectiveCents.toString())}</td>
                  <td data-label="Liquidado">{formatCents(row.settledCents)}</td>
                  <td data-label="Saldo"><strong>{formatCents(row.remainingCents)}</strong></td>
                  <td className="finance-action-cell" data-label="Estado e ação"><span className={`finance-status finance-status-${isCancelled ? "cancelled" : row.status}`}>{statusLabel}</span>{row.remainingCents !== "0" && BigInt(row.remainingCents) > BigInt(0) ? <PayablePaymentForm key={`${workId}:${row.installmentId}`} accounts={accountsResult} idempotencyKey={randomUUID()} payable={row} today={today} workId={workId} /> : null}</td>
                </tr>;
              })}
            </tbody></table></div>
          ) : <Empty title="Nenhuma parcela neste filtro">Quando você registrar uma compra ou contrato, os vencimentos aparecem aqui.</Empty>}
        </section>
      ) : (
        <section aria-labelledby="activity-title" className="finance-page">
          <div><span className="finance-eyebrow">Livro de eventos</span><h2 id="activity-title">Histórico financeiro</h2><p className="finance-help">Custo e compromisso são mostrados em colunas próprias; caixa registra apenas entradas e saídas efetivas.</p></div>
          {rows.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Data</th><th>Evento</th><th>Compromisso</th><th>Custo reconhecido</th><th>Pagamento</th><th>Caixa</th></tr></thead><tbody>
            {rows.map((row) => {
              if (!("eventId" in row)) return null;
              return <tr key={row.eventId}>
                <td data-label="Data">{formatCivilDate(row.occurredOn)}</td>
                <td data-label="Evento"><div className="finance-description"><strong>{row.description}</strong><span>{eventLabel(row.type)}{row.counterparty ? ` · ${row.counterparty}` : ""}</span><Link href={`/obras/${workId}/financeiro/eventos/${row.eventId}`}>Ver detalhes</Link></div></td>
                <td data-label="Compromisso">{formatCents(row.commitmentCents)}</td>
                <td data-label="Custo reconhecido">{formatCents(row.recognizedCents)}</td>
                <td data-label="Pagamento">{formatCents(row.paidCents)}</td>
                <td data-label="Caixa">{formatCents(row.cashCents)}</td>
              </tr>;
            })}
          </tbody></table></div> : <Empty title="O histórico ainda está vazio">Registre a primeira despesa para acompanhar compromisso, custo e caixa em separado.</Empty>}
        </section>
      )}
      <div className="finance-pager">
        {filters.offset > 0 ? <Link className="ui-button ui-button-secondary" href={href(Math.max(0, filters.offset - filters.limit))}>Página anterior</Link> : <span />}
        {rows.length === filters.limit ? <Link className="ui-button ui-button-secondary" href={href(filters.offset + filters.limit)}>Próxima página</Link> : null}
      </div>
    </div>
  );
}
