"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { formatCents, formatDecimalInput, formatUnitPrice } from "@/modules/budget/format";
import {
  cancelSupplierOrderAction,
  confirmSupplierQuoteAction,
  createSupplierQuoteAction,
  recordSupplierDeliveryAction,
  rejectSupplierQuoteAction,
  type PurchasingActionState,
} from "./actions";
import type { PurchasingWorkspace } from "./workspace";

const fieldClass = "grid gap-1.5 text-sm font-medium text-[var(--text)]";
const inputClass = "min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]";
const buttonClass = "inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--action)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--action-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:cursor-wait disabled:opacity-60";
const secondaryButtonClass = "inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] disabled:cursor-wait disabled:opacity-60";
const cardClass = "grid gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm sm:p-5";

function centsField(cents: string) {
  const amount = BigInt(cents);
  return `${amount / BigInt(100)},${String(amount % BigInt(100)).padStart(2, "0")}`;
}

function Feedback({ state }: { state: PurchasingActionState }) {
  return <div aria-live="polite" className="min-h-5 text-sm">
    {state.error ? <p role="alert" className="font-medium text-[var(--danger)]">{state.error}</p> : null}
    {state.success ? <p role="status" className="font-medium text-[var(--success)]">{state.success}</p> : null}
  </div>;
}

function Idempotency({ initial, state }: { initial: string; state: PurchasingActionState }) {
  return <input name="idempotencyKey" type="hidden" value={state.nextIdempotencyKey ?? initial} />;
}

function QuoteForm({
  workId, today, workspace, idempotencyKey, revision,
}: {
  workId: string;
  today: string;
  workspace: PurchasingWorkspace;
  idempotencyKey: string;
  revision?: PurchasingWorkspace["quotes"][number];
}) {
  const [state, action, pending] = useActionState(createSupplierQuoteAction, {});
  const [supplierChoice, setSupplierChoice] = useState(revision?.counterpartyId ?? (workspace.suppliers.length ? "" : "__new"));
  const initialRows = revision?.items.map((item) => ({ scopeItemId: item.scopeItemId, quantity: item.quantity, unitPrice: item.unitPrice }))
    ?? [{ scopeItemId: "", quantity: "1", unitPrice: "" }];
  const [rows, setRows] = useState(initialRows);
  const quoteTitle = revision ? `${revision.title} · revisão ${revision.revisionNumber + 1}` : "";
  const allRowsChosen = rows.every((row) => row.scopeItemId && row.quantity && row.unitPrice);
  const lineTotal = useMemo(() => rows.reduce((sum, row) => {
    try {
      const quantity = row.quantity.replace(",", ".");
      const unitPrice = row.unitPrice.replace(",", ".");
      if (!quantity || !unitPrice) return sum;
      const micros = (value: string) => {
        const [whole, fraction = ""] = value.split(".");
        return BigInt(whole) * BigInt(1_000_000) + BigInt((fraction + "000000").slice(0, 6));
      };
      return sum + (micros(quantity) * micros(unitPrice) + BigInt(5_000_000_000)) / BigInt(10_000_000_000);
    } catch { return sum; }
  }, BigInt(0)), [rows]);

  function updateRow(index: number, field: "scopeItemId" | "quantity" | "unitPrice", value: string) {
    setRows((current) => current.map((row, currentIndex) => currentIndex === index ? { ...row, [field]: value } : row));
  }

  return <form action={action} className={cardClass}>
    <input name="workId" type="hidden" value={workId} />
    <input name="revisionOfQuoteId" type="hidden" value={revision?.id ?? ""} />
    <Idempotency initial={idempotencyKey} state={state} />
    <div>
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent)]">{revision ? "Nova revisão" : "Nova cotação"}</p>
      <h2 className="mt-1 text-xl font-semibold tracking-tight">Compare antes de assumir o compromisso</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">Cada cotação fica preservada. Só aprovar cria um compromisso financeiro.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className={fieldClass}>Fornecedor
        <select className={inputClass} name="counterpartyId" value={supplierChoice} onChange={(event) => setSupplierChoice(event.target.value)} required>
          <option value="" disabled>Selecione um fornecedor</option>
          {workspace.suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          <option value="__new">Cadastrar novo fornecedor</option>
        </select>
      </label>
      {supplierChoice === "__new" ? <label className={fieldClass}>Nome do fornecedor
        <input className={inputClass} autoComplete="organization" maxLength={160} name="supplierName" required />
      </label> : null}
      <label className={fieldClass}>Identificação da cotação
        <input className={inputClass} maxLength={160} name="title" defaultValue={quoteTitle} placeholder="Ex.: Materiais da etapa de estrutura" required />
      </label>
      <label className={fieldClass}>Data da cotação<input className={inputClass} defaultValue={today} name="quotedOn" type="date" required /></label>
      <label className={fieldClass}>Validade<input className={inputClass} defaultValue={revision?.expiresOn ?? ""} name="expiresOn" type="date" /></label>
      <label className={fieldClass}>Entrega prevista<input className={inputClass} defaultValue={revision?.expectedDeliveryOn ?? ""} name="expectedDeliveryOn" type="date" /></label>
      <label className={fieldClass}>Frete (R$)<input className={inputClass} defaultValue={revision ? centsField(revision.freightCents) : "0,00"} inputMode="decimal" name="freight" placeholder="0,00" /></label>
      <label className={fieldClass}>Desconto (R$)<input className={inputClass} defaultValue={revision ? centsField(revision.discountCents) : "0,00"} inputMode="decimal" name="discount" placeholder="0,00" /></label>
      <label className={fieldClass}>Condições informadas
        <input className={inputClass} defaultValue={revision?.paymentTerms ?? ""} maxLength={1000} name="paymentTerms" placeholder="Texto informado pelo fornecedor" />
      </label>
    </div>
    <fieldset className="grid gap-3">
      <legend className="mb-2 text-sm font-semibold">Itens cotados</legend>
      {rows.map((row, index) => {
        const usedIds = new Set(rows.filter((_, otherIndex) => otherIndex !== index).map((other) => other.scopeItemId));
        return <div key={`${index}-${row.scopeItemId}`} className="grid gap-2 rounded-xl bg-[var(--surface-soft)] p-3 sm:grid-cols-[minmax(12rem,1.4fr)_minmax(7rem,.65fr)_minmax(8rem,.8fr)_auto] sm:items-end">
          <label className={fieldClass}>Item do orçamento
            <select className={inputClass} name="scopeItemId" value={row.scopeItemId} onChange={(event) => updateRow(index, "scopeItemId", event.target.value)} required>
              <option value="" disabled>Selecione</option>
              {workspace.scopeItems.map((item) => <option disabled={usedIds.has(item.id)} key={item.id} value={item.id}>{item.name} · {item.unit}</option>)}
            </select>
          </label>
          <label className={fieldClass}>Quantidade
            <input className={inputClass} inputMode="decimal" name="quantity" onChange={(event) => updateRow(index, "quantity", event.target.value)} required step="0.000001" type="number" value={row.quantity} />
          </label>
          <label className={fieldClass}>Preço unitário (R$)
            <input className={inputClass} inputMode="decimal" name="unitPrice" onChange={(event) => updateRow(index, "unitPrice", event.target.value)} required step="0.000001" type="number" value={row.unitPrice} />
          </label>
          <button className={secondaryButtonClass} disabled={rows.length <= 1} onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))} type="button">Remover</button>
        </div>;
      })}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button className={secondaryButtonClass} disabled={rows.length >= 100 || workspace.scopeItems.length <= rows.length} onClick={() => setRows((current) => [...current, { scopeItemId: "", quantity: "1", unitPrice: "" }])} type="button">Adicionar item</button>
        <p className="text-sm text-[var(--muted)]">Subtotal dos itens: <strong className="text-[var(--text)]">{formatCents(lineTotal.toString())}</strong></p>
      </div>
    </fieldset>
    {workspace.scopeItems.length === 0 ? <p className="rounded-xl bg-[var(--warning)]/10 p-3 text-sm text-[var(--warning)]">Cadastre itens no orçamento antes de registrar uma cotação.</p> : null}
    {revision ? <p className="text-xs text-[var(--muted)]">A revisão anterior permanece preservada para comparação.</p> : null}
    <div className="flex flex-wrap items-center gap-3">
      <button className={buttonClass} disabled={pending || !allRowsChosen || workspace.scopeItems.length === 0} type="submit">{pending ? "Salvando…" : "Salvar cotação"}</button>
      {revision ? <Link className={secondaryButtonClass} href={`/obras/${workId}/compras`}>Cancelar revisão</Link> : null}
    </div>
    <Feedback state={state} />
  </form>;
}

function QuoteDecisionForms({ workId, quote, today, idempotencyKeys }: {
  workId: string;
  quote: PurchasingWorkspace["quotes"][number];
  today: string;
  idempotencyKeys: { confirm: string; reject: string };
}) {
  const [confirmState, confirmAction, confirming] = useActionState(confirmSupplierQuoteAction, {});
  const [rejectState, rejectAction, rejecting] = useActionState(rejectSupplierQuoteAction, {});
  if (quote.decision) return <p className="text-sm font-medium text-[var(--muted)]">{quote.decision === "accepted" ? "Aprovada como pedido" : "Recusada, mantida no histórico"}</p>;
  return <div className="grid gap-3 border-t border-[var(--line)] pt-4 sm:grid-cols-2">
    <form action={confirmAction} className="grid gap-2">
      <input name="workId" type="hidden" value={workId} />
      <input name="quoteId" type="hidden" value={quote.id} />
      <Idempotency initial={idempotencyKeys.confirm} state={confirmState} />
      <label className={fieldClass}>Data do compromisso<input className={inputClass} defaultValue={today} name="occurredOn" type="date" required /></label>
      <button className={buttonClass} disabled={confirming} type="submit">{confirming ? "Confirmando…" : "Aprovar e criar pedido"}</button>
      <Feedback state={confirmState} />
    </form>
    <form action={rejectAction} className="grid content-start gap-2">
      <input name="workId" type="hidden" value={workId} />
      <input name="quoteId" type="hidden" value={quote.id} />
      <Idempotency initial={idempotencyKeys.reject} state={rejectState} />
      <label className={fieldClass}>Motivo da recusa<input className={inputClass} defaultValue="Condições não selecionadas" maxLength={1000} name="reason" required /></label>
      <button className={secondaryButtonClass} disabled={rejecting} type="submit">{rejecting ? "Registrando…" : "Recusar cotação"}</button>
      <Feedback state={rejectState} />
    </form>
  </div>;
}

function DeliveryAndCancelForms({ workId, today, order, idempotencyKeys }: {
  workId: string; today: string; order: PurchasingWorkspace["orders"][number]; idempotencyKeys: { delivery: string; cancel: string };
}) {
  const [deliveryState, deliveryAction, delivering] = useActionState(recordSupplierDeliveryAction, {});
  const [cancelState, cancelAction, cancelling] = useActionState(cancelSupplierOrderAction, {});
  return <div className="grid gap-4 border-t border-[var(--line)] pt-4">
    <form action={deliveryAction} className="grid gap-3">
      <input name="workId" type="hidden" value={workId} /><input name="orderId" type="hidden" value={order.id} />
      <Idempotency initial={idempotencyKeys.delivery} state={deliveryState} />
      <h4 className="font-semibold">Registrar entrega</h4>
      <div className="grid gap-2">
        {order.items.filter((item) => BigInt(item.remainingCents) > BigInt(0)).map((item) => <div key={item.id} className="grid gap-2 rounded-xl bg-[var(--surface-soft)] p-3 sm:grid-cols-[minmax(10rem,1fr)_minmax(8rem,.5fr)] sm:items-center">
          <span className="text-sm">{item.name} · faltam {formatDecimalInput(item.remainingQuantity)} {item.unit}</span>
          <><input name="orderItemId" type="hidden" value={item.id} /><label className={fieldClass}>Quantidade recebida
            <input className={inputClass} inputMode="decimal" max={item.remainingQuantity} min="0.000001" name="quantity" placeholder="Deixe em branco se não recebeu" step="0.000001" type="number" />
          </label></>
        </div>)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={fieldClass}>Data da entrega<input className={inputClass} defaultValue={today} name="occurredOn" type="date" required /></label>
        <label className={fieldClass}>Observações<input className={inputClass} maxLength={1000} name="notes" placeholder="Conferência, avarias ou observação" /></label>
      </div>
      <button className={buttonClass} disabled={delivering || order.remainingItemCount === 0} type="submit">{delivering ? "Registrando…" : "Confirmar entrega"}</button>
      <Feedback state={deliveryState} />
    </form>
    <details className="rounded-xl border border-[var(--line)] p-3">
      <summary className="cursor-pointer text-sm font-semibold">Cancelar saldo não entregue</summary>
      <form action={cancelAction} className="mt-3 grid gap-3">
        <input name="workId" type="hidden" value={workId} /><input name="orderId" type="hidden" value={order.id} />
        <Idempotency initial={idempotencyKeys.cancel} state={cancelState} />
        <p className="text-sm text-[var(--muted)]">O financeiro cancela a quantidade não recebida e ajusta parcelas em aberto. O saldo não pago precisa cobrir o cancelamento; registre devolução ou reembolso no Financeiro se esse valor já foi pago.</p>
        <label className={fieldClass}>Data do cancelamento<input className={inputClass} defaultValue={today} name="occurredOn" type="date" required /></label>
        <label className={fieldClass}>Motivo<input className={inputClass} maxLength={1000} name="reason" required /></label>
        <button className={secondaryButtonClass} disabled={cancelling || order.remainingItemCount === 0} type="submit">{cancelling ? "Cancelando…" : "Cancelar saldo"}</button>
        <Feedback state={cancelState} />
      </form>
    </details>
  </div>;
}

export function PurchasingPanel({ workId, today, workspace, idempotencyKeys, revisionQuoteId }: {
  workId: string;
  today: string;
  workspace: PurchasingWorkspace;
  idempotencyKeys: {
    quote: string;
    quoteDecisions: Record<string, { confirm: string; reject: string }>;
    orders: Record<string, { delivery: string; cancel: string }>;
  };
  revisionQuoteId?: string;
}) {
  const revision = workspace.quotes.find((quote) => quote.id === revisionQuoteId && !quote.decision);
  const sortedQuotes = [...workspace.quotes].sort((left, right) => BigInt(left.netCents) < BigInt(right.netCents) ? -1 : BigInt(left.netCents) > BigInt(right.netCents) ? 1 : 0);
  return <div className="mx-auto grid w-full max-w-6xl gap-8">
    <header className="grid gap-2">
      <nav aria-label="Navegação da obra" className="flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]"><Link className="hover:text-[var(--text)]" href={`/obras/${workId}`}>Visão geral</Link><span aria-hidden="true">/</span><span aria-current="page" className="font-semibold text-[var(--text)]">Compras</span></nav>
      <p className="mt-3 text-xs font-bold uppercase tracking-[0.16em] text-[var(--accent)]">Suprimentos · histórico rastreável</p>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Cotações e pedidos</h1>
      <p className="max-w-3xl text-sm text-[var(--muted)]">Compare propostas preservadas. Aprovar cria um compromisso; cada recebimento reconhece custo no mesmo livro financeiro.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Link className={secondaryButtonClass} href={`/obras/${workId}/financeiro`}>Abrir financeiro</Link>
        <Link className={secondaryButtonClass} href={`/obras/${workId}/orcamento`}>Abrir orçamento</Link>
      </div>
    </header>

    <section aria-label="Registrar cotação"><QuoteForm idempotencyKey={idempotencyKeys.quote} revision={revision} today={today} workId={workId} workspace={workspace} /></section>

    <section className="grid gap-4" aria-labelledby="quotes-heading">
      <div><p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent)]">Comparação</p><h2 className="mt-1 text-2xl font-semibold" id="quotes-heading">Propostas recebidas</h2></div>
      {sortedQuotes.length === 0 ? <div className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface)] p-6"><h3 className="font-semibold">Nenhuma cotação registrada</h3><p className="mt-1 text-sm text-[var(--muted)]">Salve propostas para comparar itens, frete, descontos e condições antes de assumir qualquer compromisso.</p></div> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {sortedQuotes.map((quote) => <article key={quote.id} className={cardClass}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><span className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">{quote.supplierName} · revisão {quote.revisionNumber}</span><h3 className="mt-1 text-lg font-semibold">{quote.title}</h3><p className="text-sm text-[var(--muted)]">Cotada em {quote.quotedOn}{quote.expiresOn ? ` · válida até ${quote.expiresOn}` : ""}</p></div>
              <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-sm font-bold text-[var(--accent)]">{formatCents(quote.netCents)}</span>
            </div>
            <div className="grid gap-2 text-sm">
              {quote.items.map((item) => <div className="flex flex-wrap justify-between gap-2 border-b border-[var(--line)]/60 pb-2" key={item.id}>
                <span>{item.name} · {formatDecimalInput(item.quantity)} {item.unit} × {formatUnitPrice(item.unitPrice)}</span><strong>{formatCents(item.lineCents)}</strong>
              </div>)}
              <div className="flex justify-between text-[var(--muted)]"><span>Frete</span><span>{formatCents(quote.freightCents)}</span></div>
              <div className="flex justify-between text-[var(--muted)]"><span>Desconto</span><span>− {formatCents(quote.discountCents)}</span></div>
            </div>
            <p className="rounded-xl bg-[var(--surface-soft)] p-3 text-sm"><strong>Pagamento informado:</strong> {quote.paymentTerms || "não informado"}</p>
            {quote.supersedesQuoteId ? <p className="text-xs text-[var(--muted)]">Revisão de cotação anterior, preservada.</p> : null}
            {quote.orderId ? <p className="text-sm"><Link className="font-semibold text-[var(--accent)] underline" href={`#pedido-${quote.orderId}`}>Ver pedido confirmado</Link></p> : null}
            {quote.decision === null ? <>
              <QuoteDecisionForms idempotencyKeys={idempotencyKeys.quoteDecisions[quote.id]!} quote={quote} today={today} workId={workId} />
              <Link className="text-sm font-semibold text-[var(--accent)] underline" href={`/obras/${workId}/compras?revisar=${quote.id}`}>Criar nova revisão desta cotação</Link>
            </> : <p className="border-t border-[var(--line)] pt-3 text-sm font-medium text-[var(--muted)]">{quote.decision === "accepted" ? "Aprovada como pedido" : "Recusada, mantida no histórico"}</p>}
          </article>)}
        </div>
      )}
    </section>

    <section className="grid gap-4" aria-labelledby="orders-heading">
      <div><p className="text-xs font-bold uppercase tracking-[0.14em] text-[var(--accent)]">Execução de compra</p><h2 className="mt-1 text-2xl font-semibold" id="orders-heading">Pedidos e recebimentos</h2><p className="mt-1 text-sm text-[var(--muted)]">Condições de pagamento da cotação são referência. Contas a pagar e parcelas são registradas no financeiro.</p></div>
      {workspace.orders.length === 0 ? <p className="rounded-xl bg-[var(--surface-soft)] p-4 text-sm text-[var(--muted)]">Pedidos aprovados aparecerão aqui com saldo, entregas e vínculo ao compromisso.</p> : workspace.orders.map((order) => <article className={cardClass} id={`pedido-${order.id}`} key={order.id}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--muted)]">{order.supplierName}</p><h3 className="mt-1 text-lg font-semibold">{order.title}</h3><p className="text-sm text-[var(--muted)]">Pedido registrado · {order.operationStatus === "cancelled" ? "cancelado" : order.remainingItemCount === 0 ? "recebido ou sem saldo" : "em aberto"}</p></div>
          <div className="text-right"><p className="text-xs text-[var(--muted)]">Compromisso</p><p className="font-semibold">{formatCents(order.confirmedTotalCents)}</p><p className="mt-1 text-xs text-[var(--muted)]">Saldo não reconhecido: {formatCents(order.remainingCents)}</p></div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {order.items.map((item) => <div className="rounded-xl bg-[var(--surface-soft)] p-3 text-sm" key={item.id}>
            <p className="font-semibold">{item.name}</p><p className="mt-1 text-[var(--muted)]">Recebido: {formatDecimalInput(item.recognizedQuantity)} {item.unit}</p>
            <p className="text-[var(--muted)]">Falta receber: {formatDecimalInput(item.remainingQuantity)} {item.unit} · {formatCents(item.remainingCents)}</p>
          </div>)}
        </div>
        {order.deliveries.length ? <div className="grid gap-2"><h4 className="text-sm font-semibold">Histórico de entregas</h4>{order.deliveries.map((delivery) => <div className="rounded-xl border border-[var(--line)] p-3 text-sm" key={delivery.id}><div className="flex justify-between gap-2"><strong>{delivery.occurredOn}</strong><strong>{formatCents(delivery.recognizedCents)}</strong></div><p className="text-[var(--muted)]">{delivery.notes || "Sem observações"}</p></div>)}</div> : null}
        {order.remainingItemCount > 0 ? <DeliveryAndCancelForms idempotencyKeys={idempotencyKeys.orders[order.id]!} order={order} today={today} workId={workId} /> : <p className="rounded-xl bg-[var(--accent-soft)] p-3 text-sm text-[var(--accent)]">Não há quantidade pendente para receber.</p>}
      </article>)}
    </section>
  </div>;
}
