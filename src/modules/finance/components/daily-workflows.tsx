"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, FieldLabel, Input } from "@/components/ui";
import { formatCents } from "@/modules/budget/format";
import { calculateLineCents } from "../expense-math";
import {
  createFinancialAccountAction,
  fundAccountAction,
  payInstallmentAction,
  recordExpenseAction,
  type FinanceActionState,
} from "../actions";
import type { FinancialPayableRow } from "../activity";

type SelectOption = { id: string; name: string };
type ScopeOption = SelectOption & { unit: string };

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

function IdempotencyInput({ state, initial }: { state: FinanceActionState; initial: string }) {
  return <input name="idempotencyKey" type="hidden" value={state.nextIdempotencyKey ?? initial} />;
}

export function ExpenseForm({
  workId,
  today,
  scopeItems,
  counterparties,
  accounts,
  idempotencyKey,
}: {
  workId: string;
  today: string;
  scopeItems: ScopeOption[];
  counterparties: SelectOption[];
  accounts: SelectOption[];
  idempotencyKey: string;
}) {
  const [state, action, pending] = useActionState<FinanceActionState, FormData>(recordExpenseAction, {});
  const [counterpartyChoice, setCounterpartyChoice] = useState("");
  const supplierMode = counterpartyChoice === "__new" ? "new" : "existing";
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [paidNow, setPaidNow] = useState(false);
  const total = useMemo(() => {
    try { return formatCents(calculateLineCents(quantity.replace(",", "."), unitPrice.replace(",", ".")).toString()); }
    catch { return "Confira a quantidade e o preço"; }
  }, [quantity, unitPrice]);

  return (
    <form action={action} className="finance-form finance-card">
      <input name="workId" type="hidden" value={workId} />
      <IdempotencyInput initial={idempotencyKey} state={state} />
      <div className="finance-form-grid">
        <div className="finance-field finance-field-wide">
          <FieldLabel htmlFor="expense-description">Descrição</FieldLabel>
          <Input autoComplete="off" id="expense-description" maxLength={300} name="description" required />
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor="expense-scope">Item do orçamento</FieldLabel>
          <select className="ui-input" defaultValue="" id="expense-scope" name="scopeItemId" required>
            <option disabled value="">Selecione o item relacionado</option>
            {scopeItems.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.unit}</option>)}
          </select>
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
            <Input autoComplete="organization" className="mt-2" aria-label="Novo fornecedor ou profissional" maxLength={160} name="counterpartyName" placeholder="Nome" required />
          ) : <input name="counterpartyName" type="hidden" value="" />}
          {supplierMode === "new" ? <input name="counterpartyId" type="hidden" value="" /> : null}
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor="expense-quantity">Quantidade ({scopeItems.length ? "unidade do item" : "unidade"})</FieldLabel>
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
          <Input defaultValue={today} id="expense-date" name="occurredOn" required type="date" />
        </div>
        <div className="finance-field">
          <FieldLabel htmlFor="expense-first-due">Primeiro vencimento</FieldLabel>
          <Input defaultValue={today} id="expense-first-due" name="firstDueOn" required type="date" />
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
      {!scopeItems.length ? <p className="finance-feedback finance-warning">Cadastre ao menos um item de escopo no orçamento antes de lançar uma despesa.</p> : null}
      <Feedback state={state} />
      <div className="finance-form-actions">
        <Button disabled={pending || scopeItems.length === 0} type="submit" variant="primary">{pending ? "Registrando…" : "Registrar despesa"}</Button>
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
        <IdempotencyInput initial={idempotencyKey} state={state} />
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
      <IdempotencyInput initial={idempotencyKey} state={state} />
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
