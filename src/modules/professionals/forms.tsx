"use client";

import { useActionState, useState } from "react";
import { useCommandKey } from "@/components/use-command-key";
import { formatCents } from "../dashboard/format";
import {
  applyProfessionalCreditAction,
  approveProfessionalMeasurementAction,
  cancelProfessionalMeasurementAction,
  createProfessionalMeasurementAction,
  recordProfessionalAdvanceAction,
  saveProfessionalContractAction,
  updateProfessionalMeasurementAction,
  type ProfessionalActionState,
} from "./actions";
import type { ProfessionalOverview } from "./queries";

type ScopeOption = { id: string; name: string; unit: string };
type AccountOption = { id: string; name: string; balanceCents: string };
type EditableLine = {
  lineKey?: string;
  scopeItemId: string;
  pricingMode: "unit" | "daily" | "fixed";
  quantity: string;
  unitPrice: string;
  notes?: string;
  producedQuantity?: string;
};

function Feedback({ state }: { state: ProfessionalActionState }) {
  if (state.error) return <p className="professional-error" role="alert">{state.error}</p>;
  if (state.success) return <p className="professional-success" aria-live="polite">{state.success}</p>;
  return null;
}

function FormShell({ children, state, className = "" }: {
  children: React.ReactNode;
  state: ProfessionalActionState;
  className?: string;
}) {
  return <div className={`professional-form ${className}`.trim()}>{children}<Feedback state={state} /></div>;
}

export function ContractEditor({
  workId, today, scopeItems, counterparties, contract,
}: {
  workId: string;
  today: string;
  scopeItems: ScopeOption[];
  counterparties: Array<{ id: string; name: string }>;
  contract?: ProfessionalOverview["contracts"][number];
}) {
  const [state, action, pending] = useActionState<ProfessionalActionState, FormData>(saveProfessionalContractAction, {});
  const [lines, setLines] = useState<EditableLine[]>(contract?.lines.map((line) => ({
    lineKey: line.lineKey,
    scopeItemId: line.scopeItemId,
    pricingMode: line.pricingMode,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    notes: line.notes ?? "",
    producedQuantity: line.producedQuantity,
  })) ?? [{ scopeItemId: "", pricingMode: "unit", quantity: "1", unitPrice: "", notes: "" }]);
  const changeLine = (index: number, field: keyof EditableLine, value: string) => {
    setLines((current) => current.map((line, i) => {
      if (i !== index) return line;
      if (field === "pricingMode" && value === "fixed") {
        return { ...line, pricingMode: "fixed", quantity: "1" };
      }
      return { ...line, [field]: value };
    }));
  };
  const [counterpartyId, setCounterpartyId] = useState(contract?.counterpartyId ?? "");
  const [name, setName] = useState(contract?.professionalName ?? "");
  const selectedCounterparty = counterparties.find((item) => item.id === counterpartyId);
  const dates = { validFrom: contract?.validFrom ?? today, validUntil: contract?.validUntil ?? "" };

  return (
    <FormShell state={state}>
      <form action={action} className="professional-form-grid">
        <input name="workId" type="hidden" value={workId} />
        <input name="counterpartyId" type="hidden" value={counterpartyId} />
        {contract ? <><input name="contractId" type="hidden" value={contract.id} /><input name="expectedVersion" type="hidden" value={contract.currentVersionNumber} /></> : null}
        <input name="lines" type="hidden" value={JSON.stringify(lines.map(({ lineKey, scopeItemId, pricingMode, quantity, unitPrice, notes }) => ({ lineKey, scopeItemId, pricingMode, quantity, unitPrice, notes })))} />
        {!contract ? <label className="professional-field professional-field-wide"><span>Cadastro existente (opcional)</span>
          <select className="ui-input" value={counterpartyId} onChange={(event) => {
            setCounterpartyId(event.target.value);
            setName(counterparties.find((item) => item.id === event.target.value)?.name ?? "");
          }}>
            <option value="">Novo profissional</option>
            {counterparties.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label> : null}
        <label className="professional-field"><span>Nome</span><input className="ui-input" name="professionalName" required maxLength={160} value={name} readOnly={Boolean(contract || selectedCounterparty)} onChange={(event) => setName(event.target.value)} /></label>
        <label className="professional-field"><span>Especialidade</span><input className="ui-input" name="specialty" required maxLength={120} defaultValue={contract?.specialty} /></label>
        <label className="professional-field"><span>Telefone</span><input className="ui-input" name="phone" maxLength={32} defaultValue={contract?.phone ?? ""} /></label>
        <label className="professional-field"><span>E-mail</span><input className="ui-input" name="email" type="email" maxLength={254} defaultValue={contract?.email ?? ""} /></label>
        <label className="professional-field professional-field-wide"><span>Observações do profissional</span><textarea className="ui-input" name="profileNotes" maxLength={2000} defaultValue={contract?.profileNotes ?? ""} rows={3} /></label>
        <label className="professional-field"><span>Início da vigência</span><input className="ui-input" name="validFrom" type="date" required defaultValue={dates.validFrom} /></label>
        <label className="professional-field"><span>Fim da vigência (opcional)</span><input className="ui-input" name="validUntil" type="date" defaultValue={dates.validUntil} /></label>
        <label className="professional-field professional-field-wide"><span>Condição de pagamento</span><input className="ui-input" name="paymentTerms" required maxLength={500} defaultValue={contract?.paymentTerms ?? "Vencimento definido em cada medição aprovada"} /></label>
        <label className="professional-field professional-field-wide"><span>Motivo da versão</span><input className="ui-input" name="reason" required maxLength={500} defaultValue={contract?.reason ?? "Contrato inicial"} /></label>
        <div className="professional-field professional-field-wide">
          <strong>Escopo contratado</strong>
          <p className="professional-help">Valor por item usa reais por unidade, diária ou contrato fixo. Quantidade e preço permanecem versionados.</p>
          <div className="professional-line-editor">
            {lines.map((line, index) => {
              const hasProduction = Boolean(line.producedQuantity && Number(line.producedQuantity) > 0);
              const minQuantity = hasProduction
                ? line.producedQuantity
                : (line.pricingMode === "daily" || line.pricingMode === "fixed" ? "1" : "0.000001");
              return (
                <div className="professional-line-row" key={`${line.lineKey ?? "new"}-${index}`}>
                  {line.lineKey ? <input type="hidden" value={line.lineKey} /> : null}
                  <label><span>Item do orçamento</span><select className="ui-input" value={line.scopeItemId} required disabled={hasProduction} onChange={(event) => changeLine(index, "scopeItemId", event.target.value)}>
                    <option value="">Selecione</option>{scopeItems.map((scope) => <option key={scope.id} value={scope.id}>{scope.name} · {scope.unit}</option>)}
                  </select></label>
                  <label><span>Modelo</span><select className="ui-input" value={line.pricingMode} disabled={hasProduction} onChange={(event) => changeLine(index, "pricingMode", event.target.value)}>
                    <option value="unit">Por unidade</option><option value="daily">Por diária</option><option value="fixed">Valor fixo</option>
                  </select></label>
                  <label><span>{line.pricingMode === "daily" ? "Diárias" : line.pricingMode === "fixed" ? "Unidades fixas" : "Quantidade"}</span>
                    <input className="ui-input" type="number" min={minQuantity} step={line.pricingMode === "daily" || line.pricingMode === "fixed" ? "1" : "0.000001"}
                      value={line.pricingMode === "fixed" ? "1" : line.quantity} disabled={line.pricingMode === "fixed"} required
                      onChange={(event) => changeLine(index, "quantity", event.target.value)} /></label>
                  <label><span>Preço unitário (R$)</span><input className="ui-input" type="number" min="0.000001" step="0.000001" value={line.unitPrice} required onChange={(event) => changeLine(index, "unitPrice", event.target.value)} /></label>
                  <label className="professional-line-notes"><span>Observação</span><input className="ui-input" maxLength={1000} value={line.notes ?? ""} onChange={(event) => changeLine(index, "notes", event.target.value)} /></label>
                  <button className="ui-button ui-button-quiet" type="button" disabled={lines.length === 1 || hasProduction} title={hasProduction ? "Item possui medições já produzidas e não pode ser removido" : undefined} onClick={() => setLines((current) => current.filter((_, i) => i !== index))}>Remover item</button>
                </div>
              );
            })}
          </div>
          <button className="ui-button ui-button-secondary" type="button" onClick={() => setLines((current) => [...current, { scopeItemId: "", pricingMode: "unit", quantity: "1", unitPrice: "", notes: "" }])}>Adicionar item</button>
        </div>
        <button className="ui-button ui-button-primary" disabled={pending} type="submit">{pending ? "Salvando…" : contract ? "Criar nova versão" : "Criar profissional e contrato"}</button>
      </form>
    </FormShell>
  );
}

type MeasurementDraft = {
  id: string;
  revision: number;
  measuredOn: string;
  lines: Array<{ contractLineId: string; quantity: string }>;
};

export function MeasurementEditor({
  workId, contractId, today, lines: contractLines, draft, validFrom, validUntil,
}: {
  workId: string;
  contractId: string;
  today: string;
  lines: ProfessionalOverview["contracts"][number]["lines"];
  draft?: MeasurementDraft;
  validFrom?: string;
  validUntil?: string;
}) {
  const actionHandler = draft ? updateProfessionalMeasurementAction : createProfessionalMeasurementAction;
  const [state, action, pending] = useActionState<ProfessionalActionState, FormData>(actionHandler, {});
  const [quantities, setQuantities] = useState<Record<string, string>>(
    Object.fromEntries(draft?.lines.map((line) => [line.contractLineId, line.quantity]) ?? []),
  );
  const measuredLines = Object.entries(quantities).filter(([, quantity]) => quantity.trim() !== "" && Number(quantity) > 0)
    .map(([contractLineId, quantity]) => ({ contractLineId, quantity }));
  return (
    <FormShell state={state}>
      <form action={action} className="professional-measurement-form">
        <input name="workId" type="hidden" value={workId} /><input name="contractId" type="hidden" value={contractId} />
        <input name="lines" type="hidden" value={JSON.stringify(measuredLines)} />
        {draft ? <><input name="measurementId" type="hidden" value={draft.id} /><input name="expectedRevision" type="hidden" value={draft.revision} /></> : null}
        <label className="professional-field"><span>Data da medição/diária</span><input className="ui-input" name="measuredOn" type="date" required min={validFrom} max={validUntil} defaultValue={draft?.measuredOn ?? today} /></label>
        <div className="professional-measure-lines">
          {contractLines.map((line) => <label className="professional-measure-row" key={line.id}>
            <span><strong>{line.scopeName}</strong><small>{line.pricingMode === "daily" ? "Diária" : line.pricingMode === "fixed" ? "Valor fixo" : "Por unidade"} · saldo {line.remainingQuantity} {line.unit}</small></span>
            <input aria-label={`Quantidade aceita: ${line.scopeName}`} className="ui-input" type="number" min="0" step={line.pricingMode === "daily" ? "1" : "0.000001"}
              max={line.remainingQuantity} value={quantities[line.id] ?? ""} placeholder="0" onChange={(event) => setQuantities((current) => ({ ...current, [line.id]: event.target.value }))} />
          </label>)}
        </div>
        <button className="ui-button ui-button-secondary" disabled={pending || measuredLines.length === 0} type="submit">{pending ? "Salvando…" : draft ? "Atualizar rascunho" : "Salvar rascunho"}</button>
      </form>
    </FormShell>
  );
}

export function MeasurementApprovalForm({ workId, measurement, today, idempotencyKey }: {
  workId: string;
  measurement: ProfessionalOverview["measurements"][number];
  today: string;
  idempotencyKey: string;
}) {
  const [state, action, pending] = useActionState<ProfessionalActionState, FormData>(approveProfessionalMeasurementAction, {});
  const commandKey = useCommandKey(idempotencyKey, state.nextIdempotencyKey);
  const defaultDueOn = today < measurement.measuredOn ? measurement.measuredOn : today;
  return <FormShell state={state}>
    <form action={action} className="professional-inline-form">
      <input name="workId" type="hidden" value={workId} /><input name="measurementId" type="hidden" value={measurement.id} />
      <input name="expectedRevision" type="hidden" value={measurement.revision} />
      <input name="idempotencyKey" type="hidden" value={commandKey} />
      <label className="professional-field"><span>Vencimento informado</span><input className="ui-input" name="dueOn" type="date" required min={measurement.measuredOn} defaultValue={defaultDueOn} /></label>
      <p className="professional-help">A aprovação reconhece o custo e cria a obrigação uma vez. O vencimento deve refletir o acordo real.</p>
      <button className="ui-button ui-button-primary" disabled={pending} type="submit">{pending ? "Aprovando…" : "Aprovar medição"}</button>
    </form>
  </FormShell>;
}

export function MeasurementCancellationForm({ workId, measurement, today, idempotencyKey }: {
  workId: string;
  measurement: ProfessionalOverview["measurements"][number];
  today: string;
  idempotencyKey: string;
}) {
  const [state, action, pending] = useActionState<ProfessionalActionState, FormData>(cancelProfessionalMeasurementAction, {});
  const commandKey = useCommandKey(idempotencyKey, state.nextIdempotencyKey);
  const defaultCancelledOn = today < measurement.measuredOn ? measurement.measuredOn : today;
  return <FormShell state={state}>
    <details className="professional-cancellation">
      <summary>Cancelar medição com ajuste financeiro</summary>
      <form action={action} className="professional-inline-form">
        <input name="workId" type="hidden" value={workId} /><input name="measurementId" type="hidden" value={measurement.id} />
        <input name="expectedRevision" type="hidden" value={measurement.revision} />
        <input name="idempotencyKey" type="hidden" value={commandKey} />
        <label className="professional-field"><span>Data do ajuste</span><input className="ui-input" name="cancelledOn" type="date" required min={measurement.measuredOn} defaultValue={defaultCancelledOn} /></label>
        <label className="professional-field"><span>Motivo</span><input className="ui-input" name="reason" required maxLength={1000} /></label>
        <button className="ui-button ui-button-secondary" disabled={pending} type="submit">{pending ? "Registrando…" : "Registrar cancelamento"}</button>
      </form>
    </details>
  </FormShell>;
}

export function ProfessionalAdvanceForm({ workId, contractId, today, accounts, idempotencyKey }: {
  workId: string;
  contractId: string;
  today: string;
  accounts: AccountOption[];
  idempotencyKey: string;
}) {
  const [state, action, pending] = useActionState<ProfessionalActionState, FormData>(recordProfessionalAdvanceAction, {});
  const commandKey = useCommandKey(idempotencyKey, state.nextIdempotencyKey);
  return <FormShell state={state}>
    <form action={action} className="professional-inline-form">
      <input name="workId" type="hidden" value={workId} /><input name="contractId" type="hidden" value={contractId} />
      <input name="idempotencyKey" type="hidden" value={commandKey} />
      <label className="professional-field"><span>Conta de saída</span><select className="ui-input" name="accountId" required defaultValue=""><option value="">Selecione</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {formatCents(account.balanceCents)}</option>)}</select></label>
      <label className="professional-field"><span>Valor do adiantamento</span><input className="ui-input" name="amount" required inputMode="decimal" placeholder="0,00" /></label>
      <label className="professional-field"><span>Data</span><input className="ui-input" name="occurredOn" type="date" required defaultValue={today} /></label>
      <label className="professional-field professional-field-wide"><span>Motivo</span><input className="ui-input" name="reason" required maxLength={500} /></label>
      <button className="ui-button ui-button-secondary" disabled={pending || accounts.length === 0} type="submit">{pending ? "Registrando…" : "Registrar adiantamento"}</button>
    </form>
  </FormShell>;
}

export function ProfessionalCreditForm({ workId, contractId, today, credits, payables, idempotencyKey }: {
  workId: string;
  contractId: string;
  today: string;
  credits: ProfessionalOverview["credits"];
  payables: ProfessionalOverview["payables"];
  idempotencyKey: string;
}) {
  const [state, action, pending] = useActionState<ProfessionalActionState, FormData>(applyProfessionalCreditAction, {});
  const commandKey = useCommandKey(idempotencyKey, state.nextIdempotencyKey);
  const open = payables.filter((item) => item.contractId === contractId && BigInt(item.remainingCents) > BigInt(0));
  const available = credits.filter((item) => item.contractId === contractId && BigInt(item.availableCents) > BigInt(0));
  if (open.length === 0 || available.length === 0) return null;
  return <FormShell state={state}>
    <form action={action} className="professional-inline-form">
      <input name="workId" type="hidden" value={workId} /><input name="contractId" type="hidden" value={contractId} />
      <input name="idempotencyKey" type="hidden" value={commandKey} />
      <label className="professional-field"><span>Crédito livre</span><select className="ui-input" name="creditEffectId" required defaultValue=""><option value="">Selecione o crédito</option>{available.map((credit) => <option key={credit.creditEffectId} value={credit.creditEffectId}>{credit.sourceType === "advance" ? "Adiantamento" : "Devolução"} · {formatCents(credit.availableCents)}</option>)}</select></label>
      <label className="professional-field"><span>Parcela</span><select className="ui-input" name="installmentId" required defaultValue=""><option value="">Selecione a parcela</option>{open.map((payable) => <option key={payable.installmentId} value={payable.installmentId}>{payable.dueOn} · saldo {formatCents(payable.remainingCents)}</option>)}</select></label>
      <label className="professional-field"><span>Valor a aplicar</span><input className="ui-input" name="amount" required inputMode="decimal" placeholder="0,00" /></label>
      <label className="professional-field"><span>Data</span><input className="ui-input" name="occurredOn" type="date" required defaultValue={today} /></label>
      <button className="ui-button ui-button-secondary" disabled={pending} type="submit">{pending ? "Aplicando…" : "Aplicar crédito"}</button>
    </form>
  </FormShell>;
}
