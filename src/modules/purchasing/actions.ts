"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  centsInput,
  decimalInput,
  deliveryInputSchema,
  purchasingCancellationResultSchema,
  purchasingDecisionResultSchema,
  purchasingDeliveryResultSchema,
  purchasingOrderResultSchema,
  purchasingQuoteResultSchema,
  quoteInputSchema,
} from "./schemas";

export interface PurchasingActionState {
  error?: string;
  success?: string;
  nextIdempotencyKey?: string;
}

interface RpcResult {
  data: unknown;
  error: { code?: string; message: string } | null;
}

function value(formData: FormData, key: string): string {
  const entry = formData.get(key);
  return typeof entry === "string" ? entry : "";
}

function values(formData: FormData, key: string): string[] {
  return formData.getAll(key).filter((entry): entry is string => typeof entry === "string");
}

function validUuid(input: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input);
}

function route(workId: string) {
  return `/obras/${workId}/compras`;
}

async function activeSession() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return error || !user ? null : supabase;
}

async function rpc(client: unknown, name: string, args: Record<string, unknown>): Promise<RpcResult> {
  const rpcClient = client as { rpc(rpcName: string, rpcArgs: Record<string, unknown>): PromiseLike<RpcResult> };
  return rpcClient.rpc(name, args);
}

function messageFor(code?: string, detail?: string) {
  if (code === "42501") return "Obra não encontrada ou acesso não autorizado.";
  if (code === "40001") return "A obra mudou enquanto você registrava. Atualize a página e confira novamente.";
  if (code === "23503") return "Fornecedor, cotação ou item não pertence a esta obra. Atualize a página.";
  if (code === "23505") return "Esta chave ou decisão já foi usada. Atualize a página antes de tentar novamente.";
  if (code === "23514" && detail?.includes("unpaid installments do not cover")) return "O saldo das parcelas em aberto não cobre o cancelamento. Ajuste a obrigação no Financeiro; se esse saldo já foi pago, registre devolução ou reembolso primeiro.";
  if (code === "23514" && detail?.includes("below one cent")) return "A quantidade informada não pode ser reconhecida com precisão de centavos. Ajuste a quantidade ou conclua a entrega.";
  if (code === "23514") return "A ação não cabe no saldo ou nas condições financeiras atuais. Confira os dados.";
  if (code === "22023") return "Revise os valores e as datas informados.";
  return "Não foi possível salvar. Revise os dados e tente novamente.";
}

function rpcErrorState(result: RpcResult): PurchasingActionState {
  return {
    error: messageFor(result.error?.code, result.error?.message),
    ...(result.error?.code === "23505" ? { nextIdempotencyKey: randomUUID() } : {}),
  };
}

export async function createSupplierQuoteAction(_state: PurchasingActionState, formData: FormData): Promise<PurchasingActionState> {
  const workId = value(formData, "workId");
  const idempotencyKey = value(formData, "idempotencyKey");
  const selectedSupplier = value(formData, "counterpartyId");
  const supplierName = value(formData, "supplierName").trim();
  const scopeItemIds = values(formData, "scopeItemId");
  const quantities = values(formData, "quantity");
  const unitPrices = values(formData, "unitPrice");
  if (!validUuid(workId) || !validUuid(idempotencyKey) || scopeItemIds.length === 0
      || quantities.length !== scopeItemIds.length || unitPrices.length !== scopeItemIds.length) {
    return { error: "Informe fornecedor e ao menos um item com quantidade e preço." };
  }

  let items: Array<{ scopeItemId: string; quantity: string; unitPrice: string }>;
  let freightCents: string;
  let discountCents: string;
  try {
    items = scopeItemIds.map((scopeItemId, index) => ({
      scopeItemId,
      quantity: decimalInput(quantities[index]),
      unitPrice: decimalInput(unitPrices[index]),
    }));
    freightCents = centsInput(value(formData, "freight").trim() || "0");
    discountCents = centsInput(value(formData, "discount").trim() || "0");
  } catch {
    return { error: "Use quantidades decimais e valores em reais válidos." };
  }

  const supabase = await activeSession();
  if (!supabase) return { error: "Sua sessão expirou. Entre novamente." };
  try {
    const newSupplier = selectedSupplier === "__new";
    if (newSupplier && (supplierName.length < 1 || supplierName.length > 160)) return { error: "Informe o nome do fornecedor." };
    // Validate the whole quote before any write; a new supplier gets a placeholder id until it exists.
    const input = quoteInputSchema.parse({
      counterpartyId: newSupplier ? randomUUID() : selectedSupplier,
      ...(value(formData, "revisionOfQuoteId") ? { revisionOfQuoteId: value(formData, "revisionOfQuoteId") } : {}),
      title: value(formData, "title"),
      quotedOn: value(formData, "quotedOn"),
      expiresOn: value(formData, "expiresOn") || null,
      expectedDeliveryOn: value(formData, "expectedDeliveryOn") || null,
      paymentTerms: value(formData, "paymentTerms"),
      freightCents,
      discountCents,
      items,
    });
    if (newSupplier) {
      // Reuse a supplier with the same name, so a retry after a failed save does not duplicate it.
      const existing = await supabase.from("counterparties")
        .select("id").eq("work_id", workId).ilike("name", supplierName).is("archived_at", null).limit(1).maybeSingle();
      if (existing.error) return { error: messageFor(existing.error.code) };
      if (existing.data) input.counterpartyId = existing.data.id;
      else {
        const created = await supabase.from("counterparties").insert({ work_id: workId, name: supplierName }).select("id").single();
        if (created.error) return { error: messageFor(created.error.code) };
        input.counterpartyId = created.data.id;
      }
    }
    const result = await rpc(supabase, "create_supplier_quote", {
      p_work_id: workId,
      p_key: idempotencyKey,
      p_payload: {
        counterpartyId: input.counterpartyId,
        ...(input.revisionOfQuoteId ? { revisionOfQuoteId: input.revisionOfQuoteId } : {}),
        title: input.title,
        quotedOn: input.quotedOn,
        expiresOn: input.expiresOn,
        expectedDeliveryOn: input.expectedDeliveryOn,
        paymentTerms: input.paymentTerms,
        freightCents: input.freightCents,
        discountCents: input.discountCents,
        items: input.items,
      },
    });
    if (result.error) return rpcErrorState(result);
    const parsed = purchasingQuoteResultSchema.safeParse(result.data);
    if (!parsed.success) return { error: "O retorno da cotação está inválido. Atualize a página antes de continuar." };
    revalidatePath(route(workId));
    return { success: `Cotação salva como revisão ${parsed.data.revisionNumber}.`, nextIdempotencyKey: randomUUID() };
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) return { error: "Valores acima do limite ou incompatíveis com a precisão financeira." };
    return { error: "Revise fornecedor, datas, itens e desconto antes de salvar." };
  }
}

export async function confirmSupplierQuoteAction(_state: PurchasingActionState, formData: FormData): Promise<PurchasingActionState> {
  const workId = value(formData, "workId");
  const quoteId = value(formData, "quoteId");
  const idempotencyKey = value(formData, "idempotencyKey");
  const occurredOn = value(formData, "occurredOn");
  if (![workId, quoteId, idempotencyKey].every(validUuid) || !/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)) return { error: "Data ou cotação inválida." };
  const supabase = await activeSession();
  if (!supabase) return { error: "Sua sessão expirou. Entre novamente." };
  const result = await rpc(supabase, "confirm_supplier_quote", { p_work_id: workId, p_quote_id: quoteId, p_key: idempotencyKey, p_occurred_on: occurredOn });
  if (result.error) return rpcErrorState(result);
  const parsed = purchasingOrderResultSchema.safeParse(result.data);
  if (!parsed.success) return { error: "O retorno do pedido está inválido. Atualize a página antes de continuar." };
  revalidatePath(route(workId));
  revalidatePath(`/obras/${workId}/financeiro`);
  revalidatePath(`/obras/${workId}`);
  return { success: "Pedido confirmado e compromisso registrado uma única vez.", nextIdempotencyKey: randomUUID() };
}

export async function rejectSupplierQuoteAction(_state: PurchasingActionState, formData: FormData): Promise<PurchasingActionState> {
  const workId = value(formData, "workId");
  const quoteId = value(formData, "quoteId");
  const idempotencyKey = value(formData, "idempotencyKey");
  const reason = value(formData, "reason").trim();
  if (![workId, quoteId, idempotencyKey].every(validUuid) || reason.length < 1 || reason.length > 1000) return { error: "Informe um motivo para recusar a cotação." };
  const supabase = await activeSession();
  if (!supabase) return { error: "Sua sessão expirou. Entre novamente." };
  const result = await rpc(supabase, "reject_supplier_quote", { p_work_id: workId, p_quote_id: quoteId, p_key: idempotencyKey, p_reason: reason });
  if (result.error) return rpcErrorState(result);
  if (!purchasingDecisionResultSchema.safeParse(result.data).success) return { error: "O retorno da decisão está inválido. Atualize a página antes de continuar." };
  revalidatePath(route(workId));
  return { success: "Cotação recusada e mantida no histórico.", nextIdempotencyKey: randomUUID() };
}

export async function recordSupplierDeliveryAction(_state: PurchasingActionState, formData: FormData): Promise<PurchasingActionState> {
  const workId = value(formData, "workId");
  const orderId = value(formData, "orderId");
  const idempotencyKey = value(formData, "idempotencyKey");
  const orderItemIds = values(formData, "orderItemId");
  const quantities = values(formData, "quantity");
  if (![workId, orderId, idempotencyKey].every(validUuid) || orderItemIds.length !== quantities.length) return { error: "Entrega inválida." };
  const items: Array<{ orderItemId: string; quantity: string }> = [];
  try {
    for (let index = 0; index < orderItemIds.length; index += 1) {
      if (!quantities[index].trim()) continue;
      items.push({ orderItemId: orderItemIds[index], quantity: decimalInput(quantities[index]) });
    }
    const payload = deliveryInputSchema.parse({
      occurredOn: value(formData, "occurredOn"),
      notes: value(formData, "notes"),
      items,
    });
    const supabase = await activeSession();
    if (!supabase) return { error: "Sua sessão expirou. Entre novamente." };
    const result = await rpc(supabase, "record_supplier_delivery", { p_work_id: workId, p_order_id: orderId, p_key: idempotencyKey, p_payload: payload });
    if (result.error) return rpcErrorState(result);
    const parsed = purchasingDeliveryResultSchema.safeParse(result.data);
    if (!parsed.success) return { error: "O retorno da entrega está inválido. Atualize a página antes de continuar." };
    revalidatePath(route(workId));
    revalidatePath(`/obras/${workId}/financeiro`);
    revalidatePath(`/obras/${workId}`);
    return { success: "Entrega registrada no livro de custos, sem criar outro compromisso.", nextIdempotencyKey: randomUUID() };
  } catch {
    return { error: "Informe uma quantidade positiva, uma data válida e itens desta compra." };
  }
}

export async function cancelSupplierOrderAction(_state: PurchasingActionState, formData: FormData): Promise<PurchasingActionState> {
  const workId = value(formData, "workId");
  const orderId = value(formData, "orderId");
  const idempotencyKey = value(formData, "idempotencyKey");
  const occurredOn = value(formData, "occurredOn");
  const reason = value(formData, "reason").trim();
  if (![workId, orderId, idempotencyKey].every(validUuid) || !/^\d{4}-\d{2}-\d{2}$/.test(occurredOn) || reason.length < 1 || reason.length > 1000) {
    return { error: "Informe uma data e um motivo para cancelar o saldo." };
  }
  const supabase = await activeSession();
  if (!supabase) return { error: "Sua sessão expirou. Entre novamente." };
  const result = await rpc(supabase, "cancel_supplier_order_balance", {
    p_work_id: workId, p_order_id: orderId, p_key: idempotencyKey, p_occurred_on: occurredOn, p_reason: reason,
  });
  if (result.error) return rpcErrorState(result);
  if (!purchasingCancellationResultSchema.safeParse(result.data).success) return { error: "O retorno do cancelamento está inválido. Atualize a página antes de continuar." };
  revalidatePath(route(workId));
  revalidatePath(`/obras/${workId}/financeiro`);
  revalidatePath(`/obras/${workId}`);
  return { success: "Saldo não entregue cancelado no livro financeiro.", nextIdempotencyKey: randomUUID() };
}
