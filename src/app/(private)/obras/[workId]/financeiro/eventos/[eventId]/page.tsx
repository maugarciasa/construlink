import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatCents, formatCivilDate } from "@/modules/dashboard/format";
import { fetchFinancialEventDetail, getCashReversalStatus, getReversibleAllocations } from "@/modules/finance/event-detail";
import { ReversalForm } from "@/modules/finance/components/reversal-form";
import "@/modules/finance/finance.css";

type PageProps = { params: Promise<{ workId: string; eventId: string }> };

function civilToday(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (key: string) => parts.find((item) => item.type === key)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function eventLabel(type: string) {
  const labels: Record<string, string> = {
    record_expense: "Despesa", confirm_commitment: "Compromisso", create_obligation: "Obrigação",
    recognize: "Reconhecimento", pay: "Pagamento", advance: "Adiantamento", apply_credit: "Crédito aplicado",
    adjust: "Ajuste", cancel: "Cancelamento", return: "Devolução", refund: "Reembolso", reverse: "Estorno",
    transfer: "Transferência", fund: "Aporte", draw_loan: "Liberação de financiamento", repay_loan: "Amortização",
  };
  return labels[type] ?? "Movimentação";
}

export default async function FinancialEventPage({ params }: PageProps) {
  const { workId, eventId } = await params;
  const supabase = await createSupabaseServerClient();
  const [{ data: work }, { data: event }] = await Promise.all([
    supabase.from("works").select("id,name,timezone").eq("id", workId).maybeSingle(),
    supabase.from("finance_events").select("id,work_id,type,occurred_on,recorded_at,reason,source_event_id")
      .eq("work_id", workId).eq("id", eventId).maybeSingle(),
  ]);
  if (!work || !event) notFound();

  let detail;
  try {
    detail = await fetchFinancialEventDetail(supabase, workId, eventId);
  } catch {
    return <section className="finance-page" role="alert"><h1>Detalhe indisponível</h1><p>Não foi possível consultar o histórico completo deste evento. Nenhum lançamento foi alterado.</p></section>;
  }
  const { commitments, recognitions, payments: paymentRows, adjustments } = detail;
  const itemIds = [...new Set([
    ...commitments.map((row) => row.operationItemId),
    ...recognitions.map((row) => row.operationItemId),
  ])];
  const operationItems = itemIds.length
    ? await supabase.from("operation_items").select("id,description").eq("work_id", workId).in("id", itemIds)
    : null;
  if (operationItems?.error) {
    return <section className="finance-page" role="alert"><h1>Detalhe indisponível</h1><p>Não foi possível consultar os itens vinculados ao evento.</p></section>;
  }
  const itemNames = new Map((operationItems?.data ?? []).map((row) => [row.id, row.description]));
  const reversalStatus = getCashReversalStatus({ eventId, eventType: event.type, payments: paymentRows, allocations: detail.allocations });
  const allocations = getReversibleAllocations({ eventId, eventType: event.type, payments: paymentRows, allocations: detail.allocations });
  const today = civilToday(work.timezone);

  return (
    <div className="finance-page">
      <nav aria-label="Navegação da obra" className="finance-breadcrumb">
        <Link href={`/obras/${workId}`}>{work.name}</Link><span aria-hidden="true">/</span>
        <Link href={`/obras/${workId}/financeiro`}>Financeiro</Link><span aria-hidden="true">/</span>
        <span aria-current="page">Movimentação</span>
      </nav>
      <header className="finance-page-header">
        <div><span className="finance-eyebrow">Livro financeiro · {work.name}</span><h1>Detalhe da movimentação</h1><p>O registro original permanece imutável. Correções entram como novos eventos auditáveis.</p></div>
        <Link className="ui-button ui-button-secondary" href={`/obras/${workId}/financeiro`}>Voltar ao histórico</Link>
      </header>

      <section aria-label="Dados do evento" className="finance-card">
        <dl className="finance-detail-grid">
          <div><dt>Tipo</dt><dd>{eventLabel(event.type)}</dd></div>
          <div><dt>Data efetiva</dt><dd>{formatCivilDate(event.occurred_on)}</dd></div>
          <div><dt>Registrado em</dt><dd>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: work.timezone }).format(new Date(event.recorded_at))}</dd></div>
          <div><dt>Identificador</dt><dd><code>{event.id}</code></dd></div>
          <div><dt>Evento de origem</dt><dd>{event.source_event_id ? <Link href={`/obras/${workId}/financeiro/eventos/${event.source_event_id}`}>Abrir evento de origem</Link> : "—"}</dd></div>
          <div className="finance-detail-wide"><dt>Motivo e descrição informados</dt><dd>{event.reason}</dd></div>
        </dl>
      </section>

      <section aria-labelledby="commitments-title" className="finance-card">
        <h2 id="commitments-title">Compromissos vinculados</h2>
        {commitments.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Data</th><th>Item</th><th>Quantidade</th><th>Variação</th></tr></thead><tbody>
          {commitments.map((row) => <tr key={row.id}><td>{formatCivilDate(row.occurredOn)}</td><td>{itemNames.get(row.operationItemId) ?? "Item vinculado"}</td><td>{row.quantityDelta}</td><td>{formatCents(row.amountDeltaCents)}</td></tr>)}
        </tbody></table></div> : <p className="finance-help">Este evento não alterou compromissos.</p>}
      </section>

      <section aria-labelledby="recognized-title" className="finance-card">
        <h2 id="recognized-title">Custos reconhecidos</h2>
        {recognitions.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Data</th><th>Item</th><th>Quantidade</th><th>Variação de custo</th></tr></thead><tbody>
          {recognitions.map((row) => <tr key={row.id}><td>{formatCivilDate(row.occurredOn)}</td><td>{itemNames.get(row.operationItemId) ?? "Item vinculado"}</td><td>{row.quantityDelta}</td><td>{formatCents(row.amountDeltaCents)}</td></tr>)}
        </tbody></table></div> : <p className="finance-help">Este evento não reconheceu nem corrigiu custo.</p>}
      </section>

      <section aria-labelledby="payments-title" className="finance-card">
        <h2 id="payments-title">{event.type === "apply_credit" ? "Créditos aplicados e estornos" : "Pagamentos e estornos"}</h2>
        {event.type === "apply_credit" && allocations.length ? allocations.map((allocation) => <article className="finance-detail-payment" key={`${allocation.creditEffectId ?? "credit"}-${allocation.installmentId}`}>
          <h3>Crédito aplicado · {formatCents(allocation.maximumCents)}</h3>
          <p>Parcela {allocation.installmentNumber} · Vencimento {formatCivilDate(allocation.dueOn)}</p>
          <ReversalForm
            key={`${workId}:${allocation.creditEffectId ?? "credit"}:${allocation.installmentId}`}
            workId={workId}
            sourceEventId={eventId}
            creditEffectId={allocation.creditEffectId}
            installmentId={allocation.installmentId}
            maximumCents={allocation.maximumCents}
            dueOn={formatCivilDate(allocation.dueOn)}
            today={today}
            idempotencyKey={randomUUID()}
          />
        </article>) : null}
        {paymentRows.length ? paymentRows.map((payment) => <article className="finance-detail-payment" key={payment.id}>
          <h3>{payment.sourceKind === "cash" ? "Saída de caixa" : "Pagamento direto"} · {formatCents(payment.amountCents)}</h3>
          <p>Pago em {formatCivilDate(payment.paidOn)}{payment.reference ? ` · Referência ${payment.reference}` : ""}</p>
          {allocations.filter((allocation) => allocation.paymentId === payment.id).map((allocation) => <ReversalForm
            key={`${workId}:${allocation.paymentId}:${allocation.installmentId}`}
            workId={workId}
            sourceEventId={eventId}
            paymentId={payment.id}
            installmentId={allocation.installmentId}
            maximumCents={allocation.maximumCents}
            dueOn={formatCivilDate(allocation.dueOn)}
            today={today}
            idempotencyKey={randomUUID()}
          />)}
        </article>) : (event.type !== "apply_credit" ? <p className="finance-help">Este evento não criou pagamento.</p> : (!allocations.length ? <p className="finance-help">Este crédito já foi totalmente estornado ou não possui saldo reversível.</p> : null))}
        {reversalStatus === "partial" ? <p className="finance-help">Parte da saída de caixa foi estornada; o custo reconhecido permanece.</p> : null}
        {reversalStatus === "full" ? <p className="finance-help">A saída de caixa foi totalmente estornada; o custo reconhecido permanece.</p> : null}
      </section>

      <section aria-labelledby="adjustments-title" className="finance-card">
        <h2 id="adjustments-title">Ajustes de parcelas</h2>
        {adjustments.length ? <ul>{adjustments.map((row) => <li key={row.id}>{row.reason} · {row.amountDeltaCents === null ? "Vencimento alterado" : formatCents(row.amountDeltaCents)}</li>)}</ul> : <p className="finance-help">Este evento não alterou parcelas.</p>}
      </section>
    </div>
  );
}
