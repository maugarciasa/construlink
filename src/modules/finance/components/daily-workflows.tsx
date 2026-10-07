"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import { Button, FieldLabel, Input } from "@/components/ui";
import { useCommandKey } from "@/components/use-command-key";
import { formatCents } from "@/modules/budget/format";
import { calculateLineCents } from "../expense-math";
import {
  createFinancialAccountAction,
  fundAccountAction,
  payInstallmentAction,
  recordExpenseAction,
  createQuickExpenseScopeItemAction,
  type FinanceActionState,
} from "../actions";
import type { FinancialPayableRow } from "../activity";
import { ReceiptScannerButton } from "./receipt-scanner-button";
import type { ReceiptExtractionOutput } from "../../assistant/schemas";

type SelectOption = { id: string; name: string };
type ScopeOption = SelectOption & { unit: string; environment_id?: string | null };

export function matchCounterparty(
  scannedName: string | null | undefined,
  counterparties: { id: string; name: string }[]
): { mode: "existing"; id: string; name: string } | { mode: "new"; name: string } | null {
  if (!scannedName || !scannedName.trim()) return null;
  const clean = scannedName.trim().toLowerCase().replace(/\s+/g, " ");
  const match = counterparties.find(
    (c) => c.name.trim().toLowerCase().replace(/\s+/g, " ") === clean
  );
  if (match) {
    return { mode: "existing", id: match.id, name: match.name };
  }
  return { mode: "new", name: scannedName.trim() };
}

export function formatCentsToBrlInput(cents: number | bigint | string): string {
  try {
    const amount = typeof cents === "bigint" ? cents : BigInt(Math.round(Number(cents)));
    if (amount < BigInt(0)) return "0,00";
    const whole = amount / BigInt(100);
    const fraction = String(amount % BigInt(100)).padStart(2, "0");
    return `${whole},${fraction}`;
  } catch {
    return "0,00";
  }
}

export function formatQuantityInput(quantity: number | string | undefined): string {
  if (quantity === undefined || quantity === null) return "1";
  const num = typeof quantity === "number" ? quantity : Number(String(quantity).replace(",", "."));
  if (!Number.isFinite(num) || num <= 0) return "1";
  return String(num).replace(".", ",");
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface ExtractedExpenseFormData {
  occurredOn?: string;
  counterpartyChoice?: string;
  counterpartyName?: string;
  description: string;
  quantity: string;
  unitPrice: string;
  scopeItemId?: string;
}

export function extractFormValuesFromReceipt(
  data: ReceiptExtractionOutput,
  counterparties: { id: string; name: string }[],
  availableScopeItems?: { id: string }[]
): ExtractedExpenseFormData {
  const result: ExtractedExpenseFormData = {
    description: "",
    quantity: "1",
    unitPrice: "0,00",
  };

  if (data.issueDate && /^\d{4}-\d{2}-\d{2}$/.test(data.issueDate)) {
    result.occurredOn = data.issueDate;
  }

  if (data.counterpartyName) {
    const match = matchCounterparty(data.counterpartyName, counterparties);
    if (match) {
      if (match.mode === "existing") {
        result.counterpartyChoice = match.id;
        result.counterpartyName = "";
      } else {
        result.counterpartyChoice = "__new";
        result.counterpartyName = match.name;
      }
    }
  }

  const items = data.items ?? [];
  if (items.length === 1) {
    const item = items[0];
    result.description = item.description.trim().slice(0, 300);
    const qty = item.quantity && item.quantity > 0 ? item.quantity : 1;
    result.quantity = formatQuantityInput(qty);

    let unitCents = item.unitPriceCents;
    if (unitCents <= 0 || (data.totalCents > 0 && Math.abs(unitCents * qty - data.totalCents) > 1)) {
      const effectiveTotal = data.totalCents > 0 ? data.totalCents : item.totalCents;
      if (effectiveTotal > 0) {
        unitCents = Math.round(effectiveTotal / qty);
      }
    }
    result.unitPrice = formatCentsToBrlInput(
      unitCents > 0 ? unitCents : item.totalCents
    );
    if (item.suggestedScopeItemId) {
      if (!availableScopeItems || availableScopeItems.some((s) => s.id === item.suggestedScopeItemId)) {
        result.scopeItemId = item.suggestedScopeItemId;
      }
    }
  } else if (items.length > 1) {
    const cpPrefix = data.counterpartyName ? `Compra ${data.counterpartyName.trim()}: ` : "Compra: ";
    const itemsList = items.map((i) => i.description.trim()).filter(Boolean).join(", ");
    const fullDesc = `${cpPrefix}${itemsList}`;
    result.description = fullDesc.length > 300 ? `${fullDesc.slice(0, 297)}...` : fullDesc;
    result.quantity = "1";
    result.unitPrice = formatCentsToBrlInput(data.totalCents);
    const suggested = items.find(
      (i) => i.suggestedScopeItemId && (!availableScopeItems || availableScopeItems.some((s) => s.id === i.suggestedScopeItemId))
    )?.suggestedScopeItemId;
    if (suggested) {
      result.scopeItemId = suggested;
    }
  } else {
    result.description = (data.notes || (data.counterpartyName ? `Compra ${data.counterpartyName}` : "")).slice(0, 300);
    result.quantity = "1";
    result.unitPrice = formatCentsToBrlInput(data.totalCents);
  }

  return result;
}

function Feedback({ state }: { state: FinanceActionState }) {
  if (state.error) return <p className="finance-feedback finance-error" role="alert">{state.error}</p>;
  if (state.success) return <p className="finance-feedback finance-success" role="status">{state.success}</p>;
  return null;
}

function centsAsInput(cents: string): string {
  const amount = BigInt(cents);
  const whole = amount / BigInt(100);
  const fraction = String(amount % BigInt(100)).padStart(2, "0");
  return `${whole},${fraction}`;
}

function IdempotencyInput({ initial, next }: { initial: string; next: string | undefined }) {
  const key = useCommandKey(initial, next);
  return <input name="idempotencyKey" type="hidden" value={key} />;
}

export function ExpenseForm({
  workId,
  today,
  scopeItems: initialScopeItems,
  counterparties,
  accounts,
  idempotencyKey,
  environments = [],
  categories = [],
}: {
  workId: string;
  today: string;
  scopeItems: ScopeOption[];
  counterparties: SelectOption[];
  accounts: SelectOption[];
  idempotencyKey: string;
  environments?: SelectOption[];
  categories?: SelectOption[];
}) {
  const [state, action, pending] = useActionState<FinanceActionState, FormData>(recordExpenseAction, {});
  const [scopeItemsList, setScopeItemsList] = useState(initialScopeItems);
  const [environmentsList, setEnvironmentsList] = useState(environments);
  const [counterpartyChoice, setCounterpartyChoice] = useState("");
  const [newCounterpartyName, setNewCounterpartyName] = useState("");
  const supplierMode = counterpartyChoice === "__new" ? "new" : "existing";
  const [description, setDescription] = useState("");
  const [scopeItemId, setScopeItemId] = useState("");
  const [occurredOn, setOccurredOn] = useState(today);
  const [firstDueOn, setFirstDueOn] = useState(today);
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [paidNow, setPaidNow] = useState(false);
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Quick scope & environment state
  const [showQuickItem, setShowQuickItem] = useState(false);
  const [quickItemName, setQuickItemName] = useState("");
  const [quickEnvChoice, setQuickEnvChoice] = useState("");
  const [quickNewEnvName, setQuickNewEnvName] = useState("");
  const [quickCategoryId, setQuickCategoryId] = useState(categories[0]?.id ?? "");
  const [quickPending, setQuickPending] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);

  const environmentMap = useMemo(() => {
    return new Map(environmentsList.map((e) => [e.id, e.name]));
  }, [environmentsList]);

  const handleSaveQuickItem = async () => {
    if (!quickItemName.trim()) return;
    const catId = quickCategoryId || categories[0]?.id;
    if (!catId) {
      setQuickError("Cadastre ao menos uma categoria nas configurações da obra.");
      return;
    }
    setQuickPending(true);
    setQuickError(null);
    try {
      const res = await createQuickExpenseScopeItemAction(workId, {
        name: quickItemName.trim(),
        categoryId: catId,
        environmentId: quickEnvChoice && quickEnvChoice !== "__new" ? quickEnvChoice : undefined,
        newEnvironmentName: quickEnvChoice === "__new" ? quickNewEnvName.trim() : undefined,
        unit: "un",
      });
      if (!res.ok || !res.scopeItem) {
        setQuickError(res.error || "Falha ao criar item.");
        return;
      }
      if (res.environment) {
        setEnvironmentsList((prev) => [...prev, res.environment!]);
      }
      const newItem: ScopeOption = {
        id: res.scopeItem.id,
        name: res.scopeItem.name,
        unit: res.scopeItem.unit,
        environment_id: res.scopeItem.environmentId ?? null,
      };
      setScopeItemsList((prev) => [newItem, ...prev]);
      setScopeItemId(newItem.id);
      setShowQuickItem(false);
      setQuickItemName("");
      setQuickNewEnvName("");
      setQuickEnvChoice("");
    } catch {
      setQuickError("Erro ao criar item.");
    } finally {
      setQuickPending(false);
    }
  };

  const total = useMemo(() => {
    try { return formatCents(calculateLineCents(quantity.replace(",", "."), unitPrice.replace(",", ".")).toString()); }
    catch { return "Confira a quantidade e o preço"; }
  }, [quantity, unitPrice]);

  const handleScanned = (data: ReceiptExtractionOutput, file: File) => {
    setAttachedFile(file);
    if (fileInputRef.current && typeof DataTransfer !== "undefined") {
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInputRef.current.files = dt.files;
      } catch {
        // DataTransfer may be unavailable in some environments
      }
    }

    const extracted = extractFormValuesFromReceipt(data, counterparties, scopeItemsList);
    if (extracted.occurredOn) {
      setOccurredOn(extracted.occurredOn);
      setFirstDueOn(extracted.occurredOn);
    }
    if (extracted.counterpartyChoice) {
      setCounterpartyChoice(extracted.counterpartyChoice);
      if (extracted.counterpartyChoice === "__new") {
        setNewCounterpartyName(extracted.counterpartyName ?? "");
      }
    }
    if (extracted.description) {
      setDescription(extracted.description);
    }
    if (extracted.quantity) {
      setQuantity(extracted.quantity);
    }
    if (extracted.unitPrice) {
      setUnitPrice(extracted.unitPrice);
    }
    if (extracted.scopeItemId) {
      setScopeItemId(extracted.scopeItemId);
    }
  };

  const handleClearReceipt = () => {
    setAttachedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleFormAction = (formData: FormData) => {
    if (attachedFile && !formData.get("receiptFile")) {
      formData.set("receiptFile", attachedFile);
    }
    return action(formData);
  };

  return (
    <form action={handleFormAction} className="finance-form finance-card">
      <input name="workId" type="hidden" value={workId} />
      <IdempotencyInput initial={idempotencyKey} next={state.nextIdempotencyKey} />

      {/* Header com Scanner de Comprovante */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)]">
        <div className="flex flex-col gap-0.5">
          <strong className="text-sm font-semibold text-[var(--text)]">Leitura de comprovante com IA</strong>
          <span className="text-xs text-[var(--muted)]">Preencha fornecedor, data, itens e valores automaticamente via foto ou PDF</span>
        </div>
        <ReceiptScannerButton onScanned={handleScanned} workId={workId} />
      </div>

      {/* Card do Comprovante Anexado */}
      {attachedFile ? (
        <div
          aria-label="Comprovante anexado"
          className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)]"
          role="region"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText aria-hidden="true" className="text-[var(--accent)] shrink-0" size={20} />
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-semibold truncate text-[var(--text)]">{attachedFile.name}</span>
              <span className="text-[11px] text-[var(--muted)]">{formatFileSize(attachedFile.size)}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              className="text-xs py-1 px-2.5 min-h-8"
              onClick={handleClearReceipt}
              type="button"
              variant="secondary"
            >
              Remover
            </Button>
          </div>
        </div>
      ) : null}

      <input ref={fileInputRef} aria-hidden="true" className="hidden" name="receiptFile" tabIndex={-1} type="file" />

      <div className="finance-form-grid">
        <div className="finance-field finance-field-wide">
          <FieldLabel htmlFor="expense-description">Descrição</FieldLabel>
          <Input
            autoComplete="off"
            id="expense-description"
            maxLength={300}
            name="description"
            onChange={(event) => setDescription(event.currentTarget.value)}
            required
            value={description}
          />
        </div>
        <div className="finance-field">
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="expense-scope">Item do orçamento</FieldLabel>
            <button
              className="text-xs text-[var(--accent)] hover:underline font-medium inline-flex items-center gap-1"
              onClick={() => setShowQuickItem((prev) => !prev)}
              type="button"
            >
              + Novo item / ambiente
            </button>
          </div>
          <select
            className="ui-input"
            id="expense-scope"
            name="scopeItemId"
            onChange={(event) => setScopeItemId(event.currentTarget.value)}
            required
            value={scopeItemId}
          >
            <option disabled value="">Selecione o item relacionado</option>
            {scopeItemsList.map((item) => {
              const envName = item.environment_id ? environmentMap.get(item.environment_id) : undefined;
              return (
                <option key={item.id} value={item.id}>
                  {item.name}{envName ? ` (${envName})` : ""} · {item.unit}
                </option>
              );
            })}
          </select>

          {showQuickItem && (
            <div className="mt-2.5 p-3 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-[var(--text)]">
                <span>Criar item de orçamento / ambiente</span>
                <button
                  type="button"
                  onClick={() => setShowQuickItem(false)}
                  className="text-[var(--muted)] hover:text-[var(--text)] text-xs"
                >
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Nome do item</label>
                  <Input
                    className="text-xs py-1"
                    placeholder="Ex: Porcelanato, Bancada, etc."
                    value={quickItemName}
                    onChange={(e) => setQuickItemName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Ambiente</label>
                  <select
                    className="ui-input text-xs py-1"
                    value={quickEnvChoice}
                    onChange={(e) => setQuickEnvChoice(e.target.value)}
                  >
                    <option value="">Sem ambiente específico</option>
                    {environmentsList.map((env) => (
                      <option key={env.id} value={env.id}>{env.name}</option>
                    ))}
                    <option value="__new">+ Novo ambiente…</option>
                  </select>
                </div>
              </div>
              {quickEnvChoice === "__new" && (
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Nome do novo ambiente</label>
                  <Input
                    className="text-xs py-1"
                    placeholder="Ex: Cozinha, Varanda Gourmet, etc."
                    value={quickNewEnvName}
                    onChange={(e) => setQuickNewEnvName(e.target.value)}
                  />
                </div>
              )}
              {categories.length > 0 && (
                <div>
                  <label className="block text-[11px] text-[var(--muted)] mb-1">Categoria</label>
                  <select
                    className="ui-input text-xs py-1"
                    value={quickCategoryId}
                    onChange={(e) => setQuickCategoryId(e.target.value)}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}
              {quickError && <p className="text-xs text-red-500">{quickError}</p>}
              <div className="flex items-center gap-2 pt-1">
                <Button
                  type="button"
                  variant="primary"
                  disabled={quickPending || !quickItemName.trim()}
                  onClick={handleSaveQuickItem}
                  className="text-xs py-1 px-3 min-h-8"
                >
                  {quickPending ? "Salvando…" : "Criar e selecionar"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setShowQuickItem(false)}
                  className="text-xs py-1 px-2.5 min-h-8"
                >
                  Cancelar
                </Button>
              </div>
            </div>
          )}
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor="expense-counterparty">Fornecedor ou profissional</FieldLabel>
          <select
            className="ui-input"
            id="expense-counterparty"
            name={supplierMode === "new" ? undefined : "counterpartyId"}
            onChange={(event) => setCounterpartyChoice(event.currentTarget.value)}
            value={counterpartyChoice}
            required={supplierMode === "existing"}
          >
            <option value="">Selecione ou cadastre agora</option>
            {counterparties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            <option value="__new">Adicionar novo nome…</option>
          </select>
          {supplierMode === "new" ? (
            <Input
              autoComplete="organization"
              className="mt-2"
              aria-label="Novo fornecedor ou profissional"
              maxLength={160}
              name="counterpartyName"
              onChange={(event) => setNewCounterpartyName(event.currentTarget.value)}
              placeholder="Nome"
              required
              value={newCounterpartyName}
            />
          ) : <input name="counterpartyName" type="hidden" value="" />}
          {supplierMode === "new" ? <input name="counterpartyId" type="hidden" value="" /> : null}
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor="expense-quantity">Quantidade ({scopeItemsList.length ? "unidade do item" : "unidade"})</FieldLabel>
          <Input autoComplete="off" id="expense-quantity" inputMode="decimal" name="quantity" onChange={(event) => setQuantity(event.currentTarget.value)} pattern="(?:0|[1-9]\d{0,11})(?:[,.]\d{1,6})?" required value={quantity} />
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor="expense-unit-price">Preço unitário (R$)</FieldLabel>
          <Input autoComplete="off" id="expense-unit-price" inputMode="decimal" name="unitPrice" onChange={(event) => setUnitPrice(event.currentTarget.value)} pattern="(?:0|[1-9]\d{0,11})(?:[,.]\d{1,6})?" placeholder="Ex.: 125,50" required value={unitPrice} />
        </div>
        <div className="finance-total-box" aria-live="polite">
          <span>Total calculado</span><strong>{total}</strong>
          <small>Quantidade × preço unitário, arredondado ao centavo pelo mesmo critério do banco.</small>
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor="expense-date">Data da compra</FieldLabel>
          <Input id="expense-date" name="occurredOn" onChange={(event) => setOccurredOn(event.currentTarget.value)} required type="date" value={occurredOn} />
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor="expense-first-due">Primeiro vencimento</FieldLabel>
          <Input id="expense-first-due" name="firstDueOn" onChange={(event) => setFirstDueOn(event.currentTarget.value)} required type="date" value={firstDueOn} />
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor="expense-installments">Quantidade de parcelas</FieldLabel>
          <Input defaultValue="1" id="expense-installments" max="1200" min="1" name="installmentCount" required type="number" />
          <span className="finance-help">O total é dividido sem perder centavos. Vencimentos seguintes mantêm o dia do mês quando possível.</span>
        </div>
        <label className="finance-check-row">
          <input defaultChecked name="received" type="checkbox" />
          <span>Material recebido ou serviço realizado</span>
        </label>
        <label className="finance-check-row finance-check-wide">
          <input checked={paidNow} name="paidNow" onChange={(event) => setPaidNow(event.currentTarget.checked)} type="checkbox" />
          <span>Registrar pagamento integral agora</span>
        </label>
        {paidNow ? (
          <div className="finance-field">
            <FieldLabel htmlFor="expense-account">Conta de saída</FieldLabel>
            <select className="ui-input" id="expense-account" name="accountId" required>
              <option value="">Selecione a conta com saldo disponível</option>
              {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
            </select>
          </div>
        ) : <input name="accountId" type="hidden" value="" />}
      </div>
      {!scopeItemsList.length ? <p className="finance-feedback finance-warning">Você pode cadastrar um item acima com o botão &ldquo;+ Novo item / ambiente&rdquo; ou vincular no orçamento.</p> : null}
      <Feedback state={state} />
      <div className="finance-form-actions">
        <Button disabled={pending || scopeItemsList.length === 0} type="submit" variant="primary">{pending ? "Registrando…" : "Registrar despesa"}</Button>
        <span className="finance-help">A obrigação será criada uma vez; pagamentos liquidam parcelas sem repetir o custo.</span>
      </div>
    </form>
  );
}

export function PayablePaymentForm({
  workId,
  payable,
  accounts,
  today,
  idempotencyKey,
}: {
  workId: string;
  payable: FinancialPayableRow;
  accounts: SelectOption[];
  today: string;
  idempotencyKey: string;
}) {
  const [state, action, pending] = useActionState<FinanceActionState, FormData>(payInstallmentAction, {});
  return (
    <details className="finance-payment-details">
      <summary>Registrar pagamento parcial ou integral</summary>
      <form action={action} className="finance-inline-form">
        <input name="workId" type="hidden" value={workId} />
        <input name="installmentId" type="hidden" value={payable.installmentId} />
        <input name="counterpartyId" type="hidden" value={payable.counterpartyId} />
        <IdempotencyInput initial={idempotencyKey} next={state.nextIdempotencyKey} />
        <div className="finance-field">
          <FieldLabel htmlFor={`payment-amount-${payable.installmentId}`}>Valor do pagamento</FieldLabel>
          <Input defaultValue={centsAsInput(payable.remainingCents)} id={`payment-amount-${payable.installmentId}`} inputMode="decimal" name="amount" required />
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor={`payment-account-${payable.installmentId}`}>Conta</FieldLabel>
          <select className="ui-input" id={`payment-account-${payable.installmentId}`} name="accountId" required>
            <option value="">Selecione uma conta com saldo</option>
            {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select>
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor={`payment-date-${payable.installmentId}`}>Data do pagamento</FieldLabel>
          <Input defaultValue={today} id={`payment-date-${payable.installmentId}`} name="paidOn" required type="date" />
        </div>
        <Button disabled={pending || accounts.length === 0} type="submit" variant="secondary">{pending ? "Salvando…" : "Confirmar pagamento"}</Button>
        <Feedback state={state} />
      </form>
    </details>
  );
}

export function FinancialAccountForm({ workId }: { workId: string }) {
  const [state, action, pending] = useActionState<FinanceActionState, FormData>(createFinancialAccountAction, {});
  return (
    <form action={action} className="finance-form finance-card">
      <input name="workId" type="hidden" value={workId} />
      <div className="finance-form-grid">
        <div className="finance-field">
          <FieldLabel htmlFor="account-name">Nome da conta</FieldLabel>
          <Input autoComplete="off" id="account-name" maxLength={120} name="name" required />
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor="account-type">Tipo</FieldLabel>
          <select className="ui-input" defaultValue="checking" id="account-type" name="accountType">
            <option value="checking">Conta corrente</option><option value="savings">Poupança</option>
            <option value="cash">Dinheiro</option><option value="other">Outra</option>
          </select>
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor="account-institution">Instituição (opcional)</FieldLabel>
          <Input autoComplete="organization" id="account-institution" maxLength={120} name="institution" />
        </div>
      </div>
      <Feedback state={state} />
      <Button disabled={pending} type="submit" variant="primary">{pending ? "Salvando…" : "Cadastrar conta"}</Button>
    </form>
  );
}

export function FundingForm({
  workId,
  accounts,
  today,
  idempotencyKey,
}: { workId: string; accounts: SelectOption[]; today: string; idempotencyKey: string }) {
  const [state, action, pending] = useActionState<FinanceActionState, FormData>(fundAccountAction, {});
  return (
    <form action={action} className="finance-form finance-card">
      <input name="workId" type="hidden" value={workId} />
      <IdempotencyInput initial={idempotencyKey} next={state.nextIdempotencyKey} />
      <div className="finance-form-grid">
        <div className="finance-field"><FieldLabel htmlFor="fund-source">Origem dos recursos</FieldLabel><Input id="fund-source" maxLength={120} name="sourceName" placeholder="Ex.: Reserva própria" required /></div>
        <div className="finance-field"><FieldLabel htmlFor="fund-source-type">Tipo</FieldLabel><select className="ui-input" id="fund-source-type" name="sourceType"><option value="own">Recursos próprios</option><option value="gift">Presente ou ajuda</option><option value="other">Outra origem</option></select></div>
        <div className="finance-field"><FieldLabel htmlFor="fund-amount">Valor (R$)</FieldLabel><Input id="fund-amount" inputMode="decimal" name="amount" placeholder="Ex.: 10.000,00" required /></div>
        <div className="finance-field"><FieldLabel htmlFor="fund-account">Conta de entrada</FieldLabel><select className="ui-input" id="fund-account" name="accountId" required><option value="">Selecione a conta</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></div>
        <div className="finance-field"><FieldLabel htmlFor="fund-date">Data</FieldLabel><Input defaultValue={today} id="fund-date" name="occurredOn" required type="date" /></div>
      </div>
      <p className="finance-help">Aporte altera o saldo de caixa e registra a origem. Ele não reduz o custo reconhecido nem vira receita da construção.</p>
      <Feedback state={state} />
      <Button disabled={pending || accounts.length === 0} type="submit" variant="primary">{pending ? "Registrando…" : "Registrar aporte"}</Button>
    </form>
  );
}

export function FinanceRefreshButton() {
  const router = useRouter();
  return <Button onClick={() => router.refresh()} variant="secondary">Atualizar dados</Button>;
}
