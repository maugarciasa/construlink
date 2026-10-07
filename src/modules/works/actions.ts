"use server";

import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  addClassificationSchema,
  archiveClassificationSchema,
  createWorkSchema,
  featureValues,
  updateClassificationSchema,
  updateWorkSchema,
} from "./schema";
import { initialCategories, initialFeatures, initialStages } from "./defaults";

export interface ActionState {
  error?: string;
  success?: string;
  workId?: string;
}

function getString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function workInput(formData: FormData) {
  const features = Object.fromEntries(
    Object.keys(initialFeatures).map((key) => [key, formData.get(`feature:${key}`) === "on"]),
  );
  return {
    name: getString(formData, "name"),
    buildingType: getString(formData, "buildingType"),
    lotWidthM: getString(formData, "lotWidthM"),
    lotLengthM: getString(formData, "lotLengthM"),
    environmentNames: formData.getAll("environmentName").filter((value): value is string => typeof value === "string"),
    features,
  };
}

function characteristics(data: ReturnType<typeof createWorkSchema.parse>) {
  return {
    buildingType: data.buildingType,
    lot: { widthM: data.lotWidthM, lengthM: data.lotLengthM },
    features: featureValues(data.features),
    initialEnvironmentNames: data.environmentNames,
  };
}

function stableSetupId(workId: string, kind: string, name: string): string {
  const bytes = createHash("sha256").update(`construlink:initial:${workId}:${kind}:${name}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function ensureInitialSetup(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  workId: string,
  environmentNames: string[],
) {
  const [existingStages, existingCategories, existingEnvironments] = await Promise.all([
    supabase.from("stages").select("name").eq("work_id", workId).in("name", [...initialStages]),
    supabase.from("categories").select("name").eq("work_id", workId).in("name", initialCategories.map(({ name }) => name)),
    environmentNames.length
      ? supabase.from("environments").select("name").eq("work_id", workId).in("name", environmentNames)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (existingStages.error || existingCategories.error || existingEnvironments.error) {
    return new Error("Could not read initial setup rows");
  }

  const stageNames = new Set(existingStages.data.map(({ name }) => name));
  const categoryNames = new Set(existingCategories.data.map(({ name }) => name));
  const environmentNamesSet = new Set(existingEnvironments.data.map(({ name }) => name));
  const [stages, categories, environments] = await Promise.all([
    (() => {
      const missing = initialStages.filter((name) => !stageNames.has(name));
      return missing.length
        ? supabase.from("stages").upsert(missing.map((name, sort_order) => ({
            id: stableSetupId(workId, "stage", name), work_id: workId, name, sort_order,
          })), { onConflict: "id", ignoreDuplicates: true })
        : Promise.resolve({ error: null });
    })(),
    (() => {
      const missing = initialCategories.filter(({ name }) => !categoryNames.has(name));
      return missing.length
        ? supabase.from("categories").upsert(missing.map((category, sort_order) => ({
            id: stableSetupId(workId, "category", category.name), work_id: workId,
            name: category.name, domain: category.domain, sort_order,
          })), { onConflict: "id", ignoreDuplicates: true })
        : Promise.resolve({ error: null });
    })(),
    (() => {
      const missing = environmentNames.filter((name) => !environmentNamesSet.has(name));
      return missing.length
        ? supabase.from("environments").upsert(missing.map((name, sort_order) => ({
            id: stableSetupId(workId, "environment", name), work_id: workId, name, sort_order,
          })), { onConflict: "id", ignoreDuplicates: true })
        : Promise.resolve({ error: null });
    })(),
  ]);
  return stages.error ?? categories.error ?? environments.error ?? null;
}

export async function createWorkAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = createWorkSchema.safeParse({ ...workInput(formData), workId: getString(formData, "workId") });
  if (!parsed.success) return { error: "Revise os dados da obra e tente novamente." };

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };

  const created = await supabase
    .from("works")
    .insert({
      id: parsed.data.workId,
      owner_id: user.id,
      name: parsed.data.name,
      characteristics: characteristics(parsed.data),
    })
    .select("id")
    .maybeSingle();
  if (created.error || !created.data) {
    const existing = await supabase
      .from("works")
      .select("id, owner_id, name, characteristics")
      .eq("id", parsed.data.workId)
      .maybeSingle();
    const sameSubmission = existing.data?.owner_id === user.id &&
      existing.data.name === parsed.data.name &&
      isDeepStrictEqual(existing.data.characteristics, characteristics(parsed.data));
    if (existing.error || !existing.data || !sameSubmission) {
      return { error: "Não foi possível salvar a obra. Confira os dados e tente novamente." };
    }
  }

  const workId = parsed.data.workId;
  const setupError = await ensureInitialSetup(supabase, workId, parsed.data.environmentNames);
  if (setupError) {
    return {
      error: "A obra foi criada, mas parte da configuração inicial não foi salva. Abra Configurações para concluir a revisão.",
      workId,
    };
  }

  revalidatePath("/obras");
  redirect(`/obras/${workId}`);
}

async function syncWorkEnvironments(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  workId: string,
  selectedNames: string[],
) {
  const { data: existingEnvs, error: existingError } = await supabase
    .from("environments")
    .select("id, name, archived_at, sort_order")
    .eq("work_id", workId);

  if (existingError) return existingError;

  const existingMap = new Map((existingEnvs ?? []).map((e) => [e.name, e]));
  const selectedSet = new Set(selectedNames);

  let maxOrder = (existingEnvs ?? []).reduce((max, e) => Math.max(max, e.sort_order), -1);

  // 1. Ativar ou inserir ambientes selecionados
  for (const name of selectedNames) {
    const existing = existingMap.get(name);
    if (existing) {
      if (existing.archived_at) {
        await supabase
          .from("environments")
          .update({ archived_at: null })
          .eq("id", existing.id)
          .eq("work_id", workId);
      }
    } else {
      maxOrder += 1;
      await supabase.from("environments").insert({
        id: stableSetupId(workId, "environment", name),
        work_id: workId,
        name,
        sort_order: maxOrder,
      });
    }
  }

  // 2. Arquivar ambientes ativos que foram desmarcados
  for (const env of existingEnvs ?? []) {
    if (!selectedSet.has(env.name) && !env.archived_at) {
      await supabase
        .from("environments")
        .update({ archived_at: new Date().toISOString() })
        .eq("id", env.id)
        .eq("work_id", workId);
    }
  }

  return null;
}

export async function updateWorkAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = updateWorkSchema.safeParse({
    ...workInput(formData),
    workId: getString(formData, "workId"),
    expectedVersion: getString(formData, "expectedVersion"),
  });
  if (!parsed.success) return { error: "Revise os dados da obra e tente novamente." };

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };

  const { data, error } = await supabase
    .from("works")
    .update({
      name: parsed.data.name,
      characteristics: characteristics(parsed.data),
      version: parsed.data.expectedVersion + 1,
    })
    .eq("id", parsed.data.workId)
    .eq("owner_id", user.id)
    .eq("version", parsed.data.expectedVersion)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: "A obra mudou ou não está disponível. Atualize a página antes de salvar." };

  const syncError = await syncWorkEnvironments(supabase, parsed.data.workId, parsed.data.environmentNames);
  if (syncError) {
    return { error: "Os dados da obra foram salvos, mas houve uma falha ao sincronizar os ambientes." };
  }

  revalidatePath("/obras");
  revalidatePath(`/obras/${data.id}`);
  revalidatePath("/configuracoes");
  return { success: "Obra e ambientes atualizados com sucesso." };
}

const workIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function setWorkArchivedAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const workId = getString(formData, "workId");
  const archive = getString(formData, "archive") === "1";
  if (!workIdPattern.test(workId)) return { error: "Obra inválida." };

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };

  const { data, error } = await supabase
    .from("works")
    .update({ status: archive ? "archived" : "active" })
    .eq("id", workId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: archive ? "Não foi possível arquivar a obra." : "Não foi possível reativar a obra." };

  revalidatePath("/", "layout");
  redirect("/obras");
}

export async function deleteWorkAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const workId = getString(formData, "workId");
  if (!workIdPattern.test(workId)) return { error: "Obra inválida." };

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };

  const { error } = await supabase.rpc("delete_empty_work", { p_work_id: workId });
  if (error) {
    if (error.code === "P0001") {
      return { error: "Esta obra já tem registros (financeiro, orçamento, compras, profissionais, documentos ou diário) e não pode ser excluída. Arquive-a para tirá-la da lista." };
    }
    return { error: "Não foi possível excluir a obra. Confira suas permissões e tente novamente." };
  }

  revalidatePath("/", "layout");
  redirect("/obras");
}

export async function ensureInitialSetupAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const workId = getString(formData, "workId");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workId)) {
    return { error: "Obra inválida." };
  }
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const { data: work, error: workError } = await supabase
    .from("works")
    .select("characteristics")
    .eq("id", workId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (workError || !work) return { error: "Obra não encontrada." };
  const characteristics = work.characteristics && typeof work.characteristics === "object" && !Array.isArray(work.characteristics)
    ? work.characteristics
    : {};
  const environmentNames = Array.isArray(characteristics.initialEnvironmentNames)
    ? characteristics.initialEnvironmentNames.filter((name: unknown): name is string => typeof name === "string")
    : [];
  const error = await ensureInitialSetup(supabase, workId, environmentNames);
  if (error) return { error: "Não foi possível concluir todos os itens sugeridos. Tente novamente." };
  revalidatePath("/configuracoes");
  return { success: "Itens sugeridos conferidos; alterações existentes foram preservadas." };
}

function classificationTable(kind: "stage" | "category" | "environment") {
  return kind === "stage" ? "stages" : kind === "category" ? "categories" : "environments";
}

function revalidateWorkClassifications(workId: string) {
  revalidatePath("/configuracoes");
  revalidatePath(`/obras/${workId}`);
  revalidatePath(`/obras/${workId}/orcamento`);
  revalidatePath(`/obras/${workId}/financeiro`);
  revalidatePath(`/obras/${workId}/financeiro/novo`);
  revalidatePath(`/obras/${workId}/documentos`);
}

export async function addClassificationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = addClassificationSchema.safeParse({
    workId: getString(formData, "workId"),
    kind: getString(formData, "kind"),
    name: getString(formData, "name"),
    domain: getString(formData, "domain") || undefined,
  });
  if (!parsed.success) return { error: "Informe um nome válido." };

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const table = classificationTable(parsed.data.kind);
  const { data: orderRows, error: orderError } = await supabase
    .from(table)
    .select("sort_order")
    .eq("work_id", parsed.data.workId)
    .order("sort_order", { ascending: false })
    .limit(1);
  if (orderError) return { error: "Não foi possível carregar a ordem dos itens." };
  const sort_order = (orderRows?.[0]?.sort_order ?? -1) + 1;
  const item = {
    work_id: parsed.data.workId,
    name: parsed.data.name,
    sort_order,
    ...(parsed.data.kind === "category" ? { domain: parsed.data.domain ?? "construction" } : {}),
    ...(parsed.data.kind === "stage" ? { status: "planned" } : {}),
  };
  const { error } = await supabase.from(table).insert(item);
  if (error) return { error: "Não foi possível adicionar o item. Confira se o nome já existe." };
  revalidateWorkClassifications(parsed.data.workId);
  return {};
}

export async function createEnvironmentQuickAction(
  workId: string,
  name: string
): Promise<{ ok: boolean; error?: string; environment?: { id: string; name: string } }> {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 100) {
    return { ok: false, error: "Informe um nome de ambiente válido (máx. 100 caracteres)." };
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workId)) {
    return { ok: false, error: "Obra inválida." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sua sessão expirou. Entre novamente." };

  const { data: existing } = await supabase
    .from("environments")
    .select("id, name, archived_at")
    .eq("work_id", workId)
    .ilike("name", trimmed)
    .maybeSingle();

  if (existing) {
    if (existing.archived_at) {
      await supabase
        .from("environments")
        .update({ archived_at: null })
        .eq("id", existing.id);
      revalidatePath("/configuracoes");
      revalidatePath(`/obras/${workId}`);
    }
    return { ok: true, environment: { id: existing.id, name: existing.name } };
  }

  const { data: orderRows } = await supabase
    .from("environments")
    .select("sort_order")
    .eq("work_id", workId)
    .order("sort_order", { ascending: false })
    .limit(1);

  const sortOrder = (orderRows?.[0]?.sort_order ?? -1) + 1;

  const { data, error } = await supabase
    .from("environments")
    .insert({
      work_id: workId,
      name: trimmed,
      sort_order: sortOrder,
    })
    .select("id, name")
    .single();

  if (error || !data) {
    return { ok: false, error: "Não foi possível cadastrar o ambiente. Verifique se já existe." };
  }

  revalidatePath("/configuracoes");
  revalidatePath(`/obras/${workId}`);
  revalidatePath(`/obras/${workId}/orcamento`);
  revalidatePath(`/obras/${workId}/financeiro/novo`);
  revalidatePath(`/obras/${workId}/documentos`);

  return { ok: true, environment: { id: data.id, name: data.name } };
}

export async function updateClassificationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = updateClassificationSchema.safeParse({
    workId: getString(formData, "workId"),
    kind: getString(formData, "kind"),
    id: getString(formData, "id"),
    name: getString(formData, "name"),
    domain: getString(formData, "domain") || undefined,
    status: getString(formData, "status") || undefined,
    plannedStartOn: getString(formData, "plannedStartOn"),
    plannedEndOn: getString(formData, "plannedEndOn"),
  });
  if (!parsed.success) return { error: "Revise os campos do item e as datas previstas." };

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const table = classificationTable(parsed.data.kind);
  const update = {
    name: parsed.data.name,
    ...(parsed.data.kind === "category" ? { domain: parsed.data.domain } : {}),
    ...(parsed.data.kind === "stage" ? {
      status: parsed.data.status,
      planned_start_on: parsed.data.plannedStartOn || null,
      planned_end_on: parsed.data.plannedEndOn || null,
    } : {}),
  };
  const { data, error } = await supabase
    .from(table)
    .update(update)
    .eq("id", parsed.data.id)
    .eq("work_id", parsed.data.workId)
    .is("archived_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: "Não foi possível atualizar o item. Atualize a página e tente novamente." };
  revalidateWorkClassifications(parsed.data.workId);
  return {};
}

export async function archiveClassificationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = archiveClassificationSchema.safeParse({
    workId: getString(formData, "workId"),
    kind: getString(formData, "kind"),
    id: getString(formData, "id"),
  });
  if (!parsed.success) return { error: "Item inválido." };

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };
  const { data, error } = await supabase
    .from(classificationTable(parsed.data.kind))
    .update({ archived_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .eq("work_id", parsed.data.workId)
    .is("archived_at", null)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: "Não foi possível arquivar o item." };
  revalidateWorkClassifications(parsed.data.workId);
  return {};
}

export async function unarchiveClassificationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = archiveClassificationSchema.safeParse({
    workId: getString(formData, "workId"),
    kind: getString(formData, "kind"),
    id: getString(formData, "id"),
  });
  if (!parsed.success) return { error: "Item inválido." };

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };

  const { data, error } = await supabase
    .from(classificationTable(parsed.data.kind))
    .update({ archived_at: null })
    .eq("id", parsed.data.id)
    .eq("work_id", parsed.data.workId)
    .select("id")
    .maybeSingle();

  if (error || !data) return { error: "Não foi possível reativar o item." };
  revalidateWorkClassifications(parsed.data.workId);
  return { success: "Item reativado com sucesso." };
}

export async function deleteClassificationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = archiveClassificationSchema.safeParse({
    workId: getString(formData, "workId"),
    kind: getString(formData, "kind"),
    id: getString(formData, "id"),
  });
  if (!parsed.success) return { error: "Item inválido." };

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { error: "Sua sessão expirou. Entre novamente." };

  const { error } = await supabase
    .from(classificationTable(parsed.data.kind))
    .delete()
    .eq("id", parsed.data.id)
    .eq("work_id", parsed.data.workId);

  if (error) {
    if (error.code === "23503") {
      return { error: "Este item possui registros vinculados (orçamento ou documentos) e não pode ser excluído diretamente. Você pode arquivá-lo." };
    }
    return { error: "Não foi possível excluir o item." };
  }

  revalidateWorkClassifications(parsed.data.workId);
  return { success: "Item excluído com sucesso." };
}

