"use server";

import { revalidatePath } from "next/cache";
import { monthlyDueDates } from "@/lib/dates";
import { parseBRL, splitInstallments } from "@/lib/money";
import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { executeFinancialCommand } from "./commands";
import { calculateLineCents, parseExpenseDecimal } from "./expense-math";
import { logActionError } from "@/lib/log";
import { financialAccountSchema, isoDateSchema, financialCommandSchema } from "./schemas";
import { DOCUMENT_MIME_TYPES, MAX_DOCUMENT_BYTES, normalizeDocumentMimeType } from "../documents/constants";
import { linkDocument, reserveDocument, uploadAndConfirmDocument } from "../documents/workflows";
import { readAssistantConfig } from "../assistant/config";
import { createOpenAiAssistantProvider } from "../assistant/provider";
import { createAssistantAdminClient } from "../assistant/admin-client";
import { createReceiptExtraction } from "../assistant/receipt-workflow";
import type { ReceiptExtractionOutput } from "../assistant/schemas";
import { createEnvironmentQuickAction } from "../works/actions";

export interface FinanceActionState {
  error?: string;
  success?: string;
  nextIdempotencyKey?: string;
}

function value(formData: FormData, key: string): string {
  const entry = formData.get(key);
  return typeof entry === "string" ? entry : "";
}

function validUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function financePath(workId: string) {
  return `/obras/${workId}/financeiro`;
}

function actionError(action: string, error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (code === "42501") return "Obra não encontrada ou acesso não autorizado.";
  if (code === "40001") return "O saldo mudou enquanto você registrava. Atualize a página e confira novamente.";
  if (code === "23503") return "Um item relacionado não está mais disponível nesta obra. Atualize a página.";
  if (code === "23514") return "A operação não cabe no saldo disponível ou nos valores informados. Confira e tente novamente.";
  logActionError(action, error);
  return "Não foi possível salvar. Revise os dados e tente novamente.";
}

async function activeSession() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  return { supabase, user };
}

async function maybeLoseFundingResponse(workId: string, amountCents: string): Promise<void> {
  if (process.env.NODE_ENV === "production") return;

  const fs = await import("node:fs");
  const path = await import("node:path");
  const cacheDirectory = path.resolve(process.cwd(), ".next", "cache");
  const fixturePath = path.resolve(cacheDirectory, `construlink-e2e-command-fault-${workId}.json`);
  if (
    path.dirname(fixturePath) !== cacheDirectory
    || !path.basename(fixturePath).startsWith("construlink-e2e-command-fault-")
    || !fs.existsSync(fixturePath)
  ) return;

  let fixture: unknown;
  try {
    fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  } catch {
    return;
  }

  if (
    !fixture
    || typeof fixture !== "object"
    || !("workId" in fixture)
    || !("commandType" in fixture)
    || !("amountCents" in fixture)
    || fixture.workId !== workId
    || fixture.commandType !== "fund"
    || typeof fixture.amountCents !== "string"
    || !/^[1-9]\d{0,18}$/.test(fixture.amountCents)
    || fixture.amountCents !== amountCents
  ) return;

  fs.unlinkSync(fixturePath);
  throw new Error("E2E fixture dropped the response after the financial command committed.");
}

async function findOrCreateCounterparty(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  workId: string,
  requestedId: string,
  name: string,
): Promise<string> {
  if (requestedId) {
    if (!validUuid(requestedId)) throw new Error("INVALID_COUNTERPARTY");
    const { data, error } = await supabase.from("counterparties")
      .select("id").eq("work_id", workId).eq("id", requestedId).is("archived_at", null).maybeSingle();
    if (error || !data) throw new Error("INVALID_COUNTERPARTY");
    return data.id;
  }

  const cleanName = name.trim();
  if (cleanName.length < 1 || cleanName.length > 160) throw new Error("INVALID_COUNTERPARTY");
  const existing = await supabase.from("counterparties")
    .select("id").eq("work_id", workId).eq("name", cleanName).is("archived_at", null).limit(1).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return existing.data.id;
  const created = await supabase.from("counterparties")
    .insert({ work_id: workId, name: cleanName }).select("id").single();
  if (created.error) throw created.error;
  return created.data.id;
}

export async function recordExpenseAction(_state: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const workId = value(formData, "workId");
  const scopeItemId = value(formData, "scopeItemId");
  const accountId = value(formData, "accountId");
  const enteredCounterparty = value(formData, "counterpartyId");
  const enteredCounterpartyName = value(formData, "counterpartyName");
  const description = value(formData, "description").trim();
  const occurredOn = value(formData, "occurredOn");
  const firstDueOn = value(formData, "firstDueOn");
  const idempotencyKey = value(formData, "idempotencyKey");
  const countText = value(formData, "installmentCount");
  const quantityText = value(formData, "quantity");
  const unitPriceText = value(formData, "unitPrice");
  const paidNow = formData.get("paidNow") === "on";
  const received = formData.get("received") === "on";
  let quantity: string;
  let unitPrice: string;
  let amount: bigint;
  let count: number;
  try {
    if (!validUuid(workId) || !validUuid(scopeItemId) || !validUuid(idempotencyKey)
        || description.length < 1 || description.length > 300) throw new Error("INVALID_INPUT");
    quantity = parseExpenseDecimal(quantityText, "quantity");
    unitPrice = parseExpenseDecimal(unitPriceText, "price");
    amount = calculateLineCents(quantity, unitPrice);
    if (amount <= BigInt(0)) throw new Error("INVALID_AMOUNT");
    if (!/^[1-9]\d{0,3}$/.test(countText)) throw new Error("INVALID_INSTALLMENTS");
    count = Number(countText);
    if (!Number.isSafeInteger(count) || count < 1 || count > 1200 || (paidNow && !validUuid(accountId))) throw new Error("INVALID_INSTALLMENTS");
    isoDateSchema.parse(occurredOn);
    isoDateSchema.parse(firstDueOn);
  } catch {
    return { error: "Informe uma descrição, valor, etapa de custo e vencimento válidos." };
  }

  const receiptEntry = formData.get("receiptFile") ?? formData.get("file");
  const receiptFile = receiptEntry instanceof File && receiptEntry.size > 0 ? receiptEntry : null;
  const receiptMimeType = receiptFile ? normalizeDocumentMimeType(receiptFile.name, receiptFile.type) : null;

  if (receiptFile) {
    if (receiptFile.size > MAX_DOCUMENT_BYTES) {
      return { error: "O arquivo deve ter entre 1 byte e 15 MiB." };
    }
    if (!receiptMimeType || !DOCUMENT_MIME_TYPES.includes(receiptMimeType as (typeof DOCUMENT_MIME_TYPES)[number])) {
      return { error: "Formato de arquivo não suportado. Envie PDF, JPEG, PNG ou WebP." };
    }
  }

  const session = await activeSession();
  if (!session) return { error: "Sua sessão expirou. Entre novamente." };
  try {
    const counterpartyId = await findOrCreateCounterparty(session.supabase, workId, enteredCounterparty, enteredCounterpartyName);
    const installmentAmounts = splitInstallments(amount, count);
    const dueDates = monthlyDueDates(firstDueOn, count);
    const payment = paidNow ? {
      sourceKind: "cash" as const,
      accountId,
      amount: amount.toString(),
      allocations: installmentAmounts.map((installmentAmount, index) => ({ installmentNumber: index + 1, amount: installmentAmount.toString() })),
    } : undefined;
    const command = financialCommandSchema.parse({
      version: 1,
      type: "record_expense",
      occurredOn,
      counterpartyId,
      description,
      totalAmountCents: amount.toString(),
      items: [{
        scopeItemId,
        quantity,
        unitPrice,
        recognizedQuantity: received ? quantity : "0",
      }],
      installments: installmentAmounts.map((installmentAmount, index) => ({ dueOn: dueDates[index], amount: installmentAmount.toString() })),
      ...(payment ? { payment } : {}),
    });
    const commandResult = await executeFinancialCommand(session.supabase, workId, idempotencyKey, command);

    let documentAttached = false;
    if (receiptFile && receiptMimeType) {
      try {
        const mimeType = receiptMimeType as (typeof DOCUMENT_MIME_TYPES)[number];
        const reservation = await reserveDocument(session.supabase, {
          workId,
          filename: receiptFile.name || "comprovante",
          mimeType,
          sizeBytes: receiptFile.size,
        });
        const bytes = new Uint8Array(await receiptFile.arrayBuffer());
        const uploadResult = await uploadAndConfirmDocument(session.supabase, {
          workId,
          documentId: reservation.documentId,
          filename: receiptFile.name || "comprovante",
          mimeType,
          sizeBytes: receiptFile.size,
          bytes,
        });
        if (uploadResult.ok) {
          if (typeof linkDocument === "function" && commandResult?.eventId) {
            await linkDocument(session.supabase, {
              workId,
              documentId: reservation.documentId,
              target: { kind: "finance_event", id: commandResult.eventId },
            });
          }
          documentAttached = true;
        }
      } catch (error) {
        logActionError("recordExpenseAction:uploadReceipt", error);
      }
    }

    revalidatePath(`/obras/${workId}`);
    revalidatePath(financePath(workId));

    if (receiptFile) {
      if (documentAttached) {
        revalidatePath(`/obras/${workId}/comprovantes`);
        revalidatePath(`/obras/${workId}/documentos`);
        return {
          success: "Despesa registrada e comprovante anexado aos documentos da obra.",
          nextIdempotencyKey: randomUUID(),
        };
      }
      return {
        success: "Despesa registrada. O comprovante anexado não pôde ser salvo automaticamente.",
        nextIdempotencyKey: randomUUID(),
      };
    }

    return { success: "Despesa registrada no histórico financeiro.", nextIdempotencyKey: randomUUID() };
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_COUNTERPARTY") {
      return { error: "Escolha um fornecedor desta obra ou informe um nome válido." };
    }
    if (error instanceof RangeError || error instanceof TypeError) {
      return { error: "O valor ou parcelamento excede o limite financeiro suportado." };
    }
    return { error: actionError("recordExpenseAction", error) };
  }
}

function parseFinanceMoney(text: string): bigint {
  const trimmed = text.trim();
  if (!trimmed.includes(",") && /^-?(?:R\$\s*)?(?:0|[1-9]\d*)\.\d{1,2}$/.test(trimmed)) {
    return parseBRL(trimmed.replace(".", ","));
  }
  return parseBRL(text);
}

export async function payInstallmentAction(_state: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const workId = value(formData, "workId");
  const installmentId = value(formData, "installmentId");
  const counterpartyId = value(formData, "counterpartyId");
  const accountId = value(formData, "accountId");
  const idempotencyKey = value(formData, "idempotencyKey");
  let amount: bigint;
  try {
    if (![workId, installmentId, counterpartyId, accountId, idempotencyKey].every(validUuid)) throw new Error("INVALID_INPUT");
    amount = parseFinanceMoney(value(formData, "amount"));
    if (amount <= BigInt(0)) throw new Error("INVALID_AMOUNT");
    isoDateSchema.parse(value(formData, "paidOn"));
  } catch {
    return { error: "Informe uma parcela, conta, data e valor de pagamento válidos." };
  }
  const session = await activeSession();
  if (!session) return { error: "Sua sessão expirou. Entre novamente." };
  try {
    const command = financialCommandSchema.parse({
      version: 1,
      type: "pay",
      occurredOn: value(formData, "paidOn"),
      sourceKind: "cash",
      accountId,
      counterpartyId,
      amount: amount.toString(),
      allocations: [{ installmentId, amount: amount.toString() }],
    });
    await executeFinancialCommand(session.supabase, workId, idempotencyKey, command);
    revalidatePath(`/obras/${workId}`);
    revalidatePath(financePath(workId));
    return { success: "Pagamento registrado. O custo reconhecido não foi lançado novamente.", nextIdempotencyKey: randomUUID() };
  } catch (error) {
    return { error: error instanceof RangeError || error instanceof TypeError
      ? "O valor do pagamento excede o limite suportado."
      : actionError("payInstallmentAction", error) };
  }
}

export async function reversePaymentAllocationAction(_state: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const workId = value(formData, "workId");
  const sourceEventId = value(formData, "sourceEventId");
  const paymentId = value(formData, "paymentId");
  const creditEffectId = value(formData, "creditEffectId");
  const installmentId = value(formData, "installmentId");
  const idempotencyKey = value(formData, "idempotencyKey");
  const reason = value(formData, "reason").trim();
  let amount: bigint;
  try {
    if (![workId, sourceEventId, installmentId, idempotencyKey].every(validUuid)
      || (!paymentId && !creditEffectId)
      || (paymentId && !validUuid(paymentId))
      || (creditEffectId && !validUuid(creditEffectId))
      || reason.length < 1 || reason.length > 1000) throw new Error("INVALID_INPUT");
    amount = parseFinanceMoney(value(formData, "amount"));
    if (amount <= BigInt(0)) throw new Error("INVALID_AMOUNT");
    isoDateSchema.parse(value(formData, "occurredOn"));
  } catch {
    return { error: "Informe valor, data e motivo válidos para estornar esta parcela." };
  }

  const session = await activeSession();
  if (!session) return { error: "Sua sessão expirou. Entre novamente." };
  try {
    const command = financialCommandSchema.parse({
      version: 1,
      type: "reverse",
      occurredOn: value(formData, "occurredOn"),
      sourceEventId,
      ...(paymentId ? { paymentId } : {}),
      ...(creditEffectId ? { creditEffectId } : {}),
      amountCents: amount.toString(),
      allocations: [{ installmentId, amountCents: amount.toString() }],
      reason,
    });
    await executeFinancialCommand(session.supabase, workId, idempotencyKey, command);
    revalidatePath(`/obras/${workId}`);
    revalidatePath(financePath(workId));
    revalidatePath(`${financePath(workId)}/eventos/${sourceEventId}`);
    return { success: "Estorno registrado. O custo reconhecido permanece.", nextIdempotencyKey: randomUUID() };
  } catch (error) {
    return { error: actionError("reversePaymentAllocationAction", error) };
  }
}

export async function fundAccountAction(_state: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const workId = value(formData, "workId");
  const accountId = value(formData, "accountId");
  const sourceName = value(formData, "sourceName").trim();
  const sourceType = value(formData, "sourceType");
  const idempotencyKey = value(formData, "idempotencyKey");
  const occurredOn = value(formData, "occurredOn");
  let amount: bigint;
  try {
    if (![workId, accountId, idempotencyKey].every(validUuid) || sourceName.length < 1 || sourceName.length > 120) throw new Error("INVALID_INPUT");
    amount = parseFinanceMoney(value(formData, "amount"));
    if (amount <= BigInt(0)) throw new Error("INVALID_AMOUNT");
    isoDateSchema.parse(occurredOn);
  } catch {
    return { error: "Informe origem, conta, data e aporte válidos." };
  }
  const session = await activeSession();
  if (!session) return { error: "Sua sessão expirou. Entre novamente." };
  try {
    const command = financialCommandSchema.parse({
      version: 1,
      type: "fund",
      occurredOn,
      accountId,
      amount: amount.toString(),
      sourceName,
      sourceType,
    });
    await executeFinancialCommand(session.supabase, workId, idempotencyKey, command);
    await maybeLoseFundingResponse(workId, amount.toString());
    revalidatePath(`/obras/${workId}`);
    revalidatePath(financePath(workId));
    revalidatePath(`${financePath(workId)}/contas`);
    return { success: "Aporte registrado como entrada de caixa, sem ser tratado como receita da obra.", nextIdempotencyKey: randomUUID() };
  } catch (error) {
    return { error: actionError("fundAccountAction", error) };
  }
}

export async function createFinancialAccountAction(_state: FinanceActionState, formData: FormData): Promise<FinanceActionState> {
  const workId = value(formData, "workId");
  if (!validUuid(workId)) {
    return { error: "Informe um nome e tipo de conta válidos." };
  }
  const parsed = financialAccountSchema.safeParse({
    name: value(formData, "name"),
    accountType: value(formData, "accountType"),
    institution: value(formData, "institution") || undefined,
    identifierSuffix: value(formData, "identifierSuffix") || undefined,
  });
  if (!parsed.success) {
    return { error: "Informe um nome e tipo de conta válidos." };
  }
  const session = await activeSession();
  if (!session) return { error: "Sua sessão expirou. Entre novamente." };
  try {
    const { error } = await session.supabase.from("financial_accounts").insert({
      work_id: workId,
      name: parsed.data.name,
      account_type: parsed.data.accountType,
      institution: parsed.data.institution ?? null,
      identifier_suffix: parsed.data.identifierSuffix ?? null,
    });
    if (error) {
      if (error.code === "23505") {
        return { error: "Não foi possível cadastrar a conta. O nome pode já estar em uso." };
      }
      logActionError("createFinancialAccountAction", error);
      return { error: "Não foi possível cadastrar a conta. Revise os dados e tente novamente." };
    }
    revalidatePath(`${financePath(workId)}/contas`);
    return { success: "Conta financeira cadastrada." };
  } catch (error) {
    logActionError("createFinancialAccountAction", error);
    return { error: "Não foi possível cadastrar a conta. Revise os dados e tente novamente." };
  }
}

const MAX_SCAN_RECEIPT_BYTES = 15 * 1024 * 1024;
const ALLOWED_SCAN_RECEIPT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

export async function scanReceiptAction(
  formData: FormData
): Promise<{ ok: true; data: ReceiptExtractionOutput } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, error: "Entre novamente para escanear comprovantes." };
  }

  const workId = value(formData, "workId");
  if (!validUuid(workId)) {
    return { ok: false, error: "Obra não encontrada ou acesso não autorizado." };
  }

  const { data: work, error: workError } = await supabase
    .from("works")
    .select("id")
    .eq("id", workId)
    .maybeSingle();

  if (workError || !work) {
    return { ok: false, error: "Obra não encontrada ou acesso não autorizado." };
  }

  const fileEntry = formData.get("file") ?? formData.get("receiptFile");
  if (!(fileEntry instanceof File)) {
    return { ok: false, error: "Escolha o arquivo do comprovante." };
  }

  if (fileEntry.size < 1 || fileEntry.size > MAX_SCAN_RECEIPT_BYTES) {
    return { ok: false, error: "O arquivo deve ter entre 1 byte e 15 MiB." };
  }

  const mimeType = normalizeDocumentMimeType(fileEntry.name, fileEntry.type);

  if (!ALLOWED_SCAN_RECEIPT_MIME_TYPES.includes(mimeType)) {
    return { ok: false, error: "Formato de arquivo não suportado. Envie PDF, JPEG, PNG ou WebP." };
  }

  const config = readAssistantConfig();
  if (!config) {
    return { ok: false, error: "Assistente de visão offline. Configure o provedor de IA e o orçamento." };
  }

  try {
    const { data: scopeItemsData, error: scopeError } = await supabase
      .from("scope_items")
      .select("id, name, unit")
      .eq("work_id", workId)
      .is("archived_at", null);

    if (scopeError) {
      throw scopeError;
    }

    const scopeItems = (scopeItemsData ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      unit: item.unit ?? undefined,
    }));

    const arrayBuffer = await fileEntry.arrayBuffer();
    const imageBase64 = Buffer.from(arrayBuffer).toString("base64");

    const provider = createOpenAiAssistantProvider(config);
    const data = await createReceiptExtraction(supabase, {
      workId,
      imageBase64,
      mimeType,
      scopeItems,
    }, {
      config,
      provider,
      adminClient: createAssistantAdminClient(),
    });

    return { ok: true, data };
  } catch (error) {
    logActionError("scanReceiptAction", error);
    const message = error instanceof Error ? error.message : "Falha ao escanear comprovante.";
    return { ok: false, error: message };
  }
}

export async function createQuickExpenseScopeItemAction(
  workId: string,
  input: {
    name: string;
    categoryId: string;
    environmentId?: string;
    newEnvironmentName?: string;
    unit?: string;
  }
): Promise<{
  ok: boolean;
  error?: string;
  scopeItem?: { id: string; name: string; unit: string; environmentId?: string };
  environment?: { id: string; name: string };
}> {
  const trimmedName = input.name.trim();
  if (!trimmedName || trimmedName.length > 160) {
    return { ok: false, error: "Informe um nome válido para o item de orçamento (máx. 160 caracteres)." };
  }
  if (!validUuid(workId) || !validUuid(input.categoryId)) {
    return { ok: false, error: "Obra ou categoria inválida." };
  }

  const session = await activeSession();
  if (!session) return { ok: false, error: "Sua sessão expirou. Entre novamente." };

  let envId = input.environmentId && validUuid(input.environmentId) ? input.environmentId : null;
  let createdEnv: { id: string; name: string } | undefined;

  if (input.newEnvironmentName?.trim()) {
    const envResult = await createEnvironmentQuickAction(workId, input.newEnvironmentName.trim());
    if (envResult.ok && envResult.environment) {
      envId = envResult.environment.id;
      createdEnv = envResult.environment;
    }
  }

  const unit = (input.unit?.trim() || "un").slice(0, 32);

  const { data: created, error } = await session.supabase
    .from("scope_items")
    .insert({
      work_id: workId,
      name: trimmedName,
      item_type: "material",
      cost_domain: "construction",
      category_id: input.categoryId,
      environment_id: envId,
      unit,
      created_by: session.user.id,
    })
    .select("id, name, unit, environment_id")
    .single();

  if (error || !created) {
    return { ok: false, error: "Não foi possível criar o item de orçamento." };
  }

  revalidatePath(`/obras/${workId}/financeiro/novo`);
  revalidatePath(`/obras/${workId}/orcamento`);

  return {
    ok: true,
    scopeItem: {
      id: created.id,
      name: created.name,
      unit: created.unit,
      environmentId: created.environment_id ?? undefined,
    },
    environment: createdEnv,
  };
}


