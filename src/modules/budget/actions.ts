"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseBRL } from "@/lib/money";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isoDateSchema } from "@/modules/finance/schemas";
import type { ReferenceItem } from "@/modules/references/actions";
import { parseDecimalInput } from "./format";
import { budgetLineInputSchema, budgetLineResultSchema, budgetSnapshotSchema } from "./schema";

export interface BudgetActionState {
  error?: string;
  success?: string;
}

function value(formData: FormData, key: string): string {
  const entry = formData.get(key);
  return typeof entry === "string" ? entry : "";
}

function route(workId: string) {
  return `/obras/${workId}/orcamento`;
}

async function activeOwner() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return { supabase, user, error };
}

function commandError(code?: string) {
  if (code === "42501") return "Obra não encontrada ou acesso não autorizado.";
  if (code === "40001") return "O rascunho mudou. Atualize a página e tente novamente.";
  if (code === "55000") return "Esta revisão está desatualizada ou já há um rascunho aberto. Confira o estado antes de continuar.";
  if (code === "23514") return "Confira os itens e a cobertura antes de publicar.";
  return "Não foi possível salvar. Confira os campos e tente novamente.";
}

export async function createBudgetDraftAction(_state: BudgetActionState, formData: FormData): Promise<BudgetActionState> {
  const workId = value(formData, "workId");
  const requestedReason = value(formData, "reason").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workId)
      || requestedReason.length > 500) return { error: "Informe um motivo válido para o orçamento." };
  const { supabase, user, error: authError } = await activeOwner();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const current = await supabase.rpc("budget_snapshot", { p_work_id: workId });
  if (current.error) return { error: commandError(current.error.code) };
  const snapshot = budgetSnapshotSchema.safeParse(current.data);
  if (!snapshot.success) return { error: "Não foi possível validar o orçamento atual." };
  if (snapshot.data.has_budget && requestedReason.length === 0) {
    return { error: "Informe o motivo desta revisão do orçamento." };
  }
  const reason = requestedReason || "Orçamento inicial";
  const { data, error } = await supabase.rpc("create_budget_draft", { p_work_id: workId, p_reason: reason });
  if (error || !data) return { error: commandError(error?.code) };
  revalidatePath(route(workId));
  redirect(`${route(workId)}?draft=${data}`);
}

export async function saveBudgetLineAction(_state: BudgetActionState, formData: FormData): Promise<BudgetActionState> {
  let input: ReturnType<typeof budgetLineInputSchema.parse>;
  try {
    input = budgetLineInputSchema.parse({
      workId: value(formData, "workId"),
      draftId: value(formData, "draftId"),
      expectedVersion: value(formData, "expectedVersion"),
      lineId: value(formData, "lineId") || null,
      scopeItemId: value(formData, "scopeItemId") || null,
      name: value(formData, "name"),
      itemType: value(formData, "itemType"),
      costDomain: value(formData, "costDomain"),
      categoryId: value(formData, "categoryId"),
      stageId: value(formData, "stageId") || null,
      environmentId: value(formData, "environmentId") || null,
      unit: value(formData, "unit"),
      quantity: parseDecimalInput(value(formData, "quantity")),
      unitPrice: parseDecimalInput(value(formData, "unitPrice")),
      notes: value(formData, "notes").trim() || null,
    });
  } catch {
    return { error: "Revise os dados. Quantidade e preço aceitam até seis casas decimais." };
  }

  const { supabase, user, error: authError } = await activeOwner();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const { data, error } = await supabase.rpc("save_budget_line", {
    p_work_id: input.workId,
    p_draft_id: input.draftId,
    p_expected_version: input.expectedVersion,
    p_line: {
      line_id: input.lineId,
      scope_item_id: input.scopeItemId,
      name: input.name,
      item_type: input.itemType,
      cost_domain: input.costDomain,
      category_id: input.categoryId,
      stage_id: input.stageId,
      environment_id: input.environmentId,
      unit: input.unit,
      quantity: input.quantity,
      unit_price: input.unitPrice,
      notes: input.notes,
    },
  });
  const result = budgetLineResultSchema.safeParse(data);
  if (error || !result.success) return { error: commandError(error?.code) };
  revalidatePath(route(input.workId));
  return { success: "Item salvo no rascunho." };
}

export async function setBudgetLineReferenceAction(_state: BudgetActionState, formData: FormData): Promise<BudgetActionState> {
  const workId = value(formData, "workId");
  const draftId = value(formData, "draftId");
  const lineId = value(formData, "lineId");
  const itemId = value(formData, "itemId");
  const expectedVersion = Number(value(formData, "expectedVersion"));
  const applyPrice = value(formData, "applyPrice") === "true";
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (![workId, draftId, lineId, itemId].every((id) => uuid.test(id))
      || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    return { error: "Selecione uma referência válida para este rascunho." };
  }
  const { supabase, user, error: authError } = await activeOwner();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const command = supabase as unknown as { rpc(name: string, args: Record<string, unknown>): Promise<{ error: { code?: string } | null }> };
  const { error } = await command.rpc("set_budget_line_reference", {
    p_work_id: workId,
    p_draft_id: draftId,
    p_line_id: lineId,
    p_expected_version: expectedVersion,
    p_item_id: itemId,
    p_apply_price: applyPrice,
  });
  if (error?.code === "23503" || error?.code === "23514") {
    return { error: "A referência não corresponde à obra, ao código ou à unidade do item." };
  }
  if (error) return { error: commandError(error.code) };
  revalidatePath(route(workId));
  return { success: applyPrice ? "Sugestão aplicada ao rascunho. Revise antes de publicar." : "Referência vinculada ao item do rascunho." };
}

export async function findBudgetReferenceCodeAction(workId: string, versionId: string, code: string): Promise<{
  ok: boolean;
  item: ReferenceItem | null;
}> {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(workId) || !uuid.test(versionId) || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/.test(code)) {
    return { ok: false, item: null };
  }
  const { supabase, user, error: authError } = await activeOwner();
  if (authError || !user) return { ok: false, item: null };
  const command = supabase as unknown as { rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: unknown }> };
  const { data, error } = await command.rpc("find_budget_reference_code", {
    p_work_id: workId, p_version_id: versionId, p_code: code,
  });
  if (error) return { ok: false, item: null };
  if (data === null) return { ok: true, item: null };
  if (typeof data !== "object" || !data || !("id" in data) || !("unitPriceCents" in data)) {
    return { ok: false, item: null };
  }
  return { ok: true, item: data as ReferenceItem };
}

export async function deleteBudgetLineAction(_state: BudgetActionState, formData: FormData): Promise<BudgetActionState> {
  const workId = value(formData, "workId");
  const draftId = value(formData, "draftId");
  const lineId = value(formData, "lineId");
  const expectedVersion = Number(value(formData, "expectedVersion"));
  if (![workId, draftId, lineId].every((id) => /^[0-9a-f-]{36}$/i.test(id)) || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    return { error: "Item ou rascunho inválido." };
  }
  const { supabase, user, error: authError } = await activeOwner();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const { error } = await supabase.rpc("delete_budget_line", {
    p_work_id: workId, p_draft_id: draftId, p_line_id: lineId, p_expected_version: expectedVersion,
  });
  if (error) return { error: commandError(error.code) };
  revalidatePath(route(workId));
  return { success: "Item removido do rascunho." };
}

export async function publishBudgetAction(_state: BudgetActionState, formData: FormData): Promise<BudgetActionState> {
  const workId = value(formData, "workId");
  const draftId = value(formData, "draftId");
  const expectedVersion = Number(value(formData, "expectedVersion"));
  if (![workId, draftId].every((id) => /^[0-9a-f-]{36}$/i.test(id)) || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    return { error: "Rascunho inválido." };
  }
  const { supabase, user, error: authError } = await activeOwner();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const { error } = await supabase.rpc("publish_budget", {
    p_work_id: workId, p_draft_id: draftId, p_expected_version: expectedVersion,
  });
  if (error) return { error: commandError(error.code) };
  revalidatePath(route(workId));
  return { success: "Orçamento publicado. Esta versão permanece no histórico." };
}

export async function createForecastDraftAction(_state: BudgetActionState, formData: FormData): Promise<BudgetActionState> {
  const workId = value(formData, "workId");
  const reason = value(formData, "reason").trim();
  const asOf = value(formData, "asOf");
  const coverageComplete = formData.get("coverageComplete") === "on";
  if (!/^[0-9a-f-]{36}$/i.test(workId) || reason.length < 1 || reason.length > 500 || !isoDateSchema.safeParse(asOf).success) {
    return { error: "Informe motivo e data de revisão válidos." };
  }
  const { supabase, user, error: authError } = await activeOwner();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const { data, error } = await supabase.rpc("create_forecast_draft", {
    p_work_id: workId, p_reason: reason, p_as_of: asOf, p_coverage_complete: coverageComplete,
  });
  if (error || !data) return { error: commandError(error?.code) };
  revalidatePath(route(workId));
  redirect(`${route(workId)}?forecast=${data}`);
}

export async function saveForecastLineAction(_state: BudgetActionState, formData: FormData): Promise<BudgetActionState> {
  const workId = value(formData, "workId");
  const draftId = value(formData, "draftId");
  const scopeItemId = value(formData, "scopeItemId");
  const expectedVersion = Number(value(formData, "expectedVersion"));
  const rawAmount = value(formData, "remainingCost");
  if (![workId, draftId, scopeItemId].every((id) => /^[0-9a-f-]{36}$/i.test(id)) || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    return { error: "Rascunho ou escopo inválido." };
  }
  let amountCents: string;
  try {
    const parsed = parseBRL(rawAmount);
    if (parsed < BigInt(0)) return { error: "O restante estimado não pode ser negativo." };
    amountCents = parsed.toString();
  } catch {
    return { error: "Informe um valor em reais válido, sem ultrapassar o limite de centavos." };
  }
  const { supabase, user, error: authError } = await activeOwner();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const { error } = await supabase.rpc("save_forecast_line", {
    p_work_id: workId,
    p_draft_id: draftId,
    p_expected_version: expectedVersion,
    p_scope_item_id: scopeItemId,
    p_remaining_cost_cents: amountCents,
    p_note: value(formData, "note").trim() || null,
  });
  if (error) return { error: commandError(error.code) };
  revalidatePath(route(workId));
  return { success: "Estimativa restante salva sem alterar os livros financeiros." };
}

export async function publishForecastAction(_state: BudgetActionState, formData: FormData): Promise<BudgetActionState> {
  const workId = value(formData, "workId");
  const draftId = value(formData, "draftId");
  const expectedVersion = Number(value(formData, "expectedVersion"));
  if (![workId, draftId].every((id) => /^[0-9a-f-]{36}$/i.test(id)) || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    return { error: "Rascunho inválido." };
  }
  const { supabase, user, error: authError } = await activeOwner();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const { error } = await supabase.rpc("publish_forecast", {
    p_work_id: workId,
    p_draft_id: draftId,
    p_expected_version: expectedVersion,
  });
  if (error) return { error: commandError(error.code) };
  revalidatePath(route(workId));
  return { success: "Estimativa restante publicada com autoria e data de revisão." };
}
