"use client";

import { startTransition, useActionState, useEffect, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Store } from "lucide-react";
import { Button, Card, FieldError, FieldLabel, Input } from "@/components/ui";
import { centsToInput } from "@/lib/format";
import { triggerHaptic } from "@/lib/haptics";
import { brlToCents } from "@/lib/form";
import { scanReceiptAction, type VoiceExpenseData } from "@/modules/assistant/actions";
import { FieldMessages } from "@/modules/shared/field-messages";
import { fieldErrorProps } from "@/modules/shared/field-errors";
import { useStickyOpen } from "@/modules/shared/use-sticky-open";
import type { ActionState } from "@/modules/shared/result";
import { CategoryPicker, LaborCalculator, type CategoryOption } from "./category-picker";
import { DeleteExpenseForm } from "./delete-expense-form";
import { DuplicateNotice } from "./duplicate-notice";
import { saveOrQueue } from "./expense-save";
import { retryExpenseId } from "./form-helpers";
import { dateForNfeMonth, notesWithNfeKey, type NfeKey } from "./nfe-key";
import { NFE_VALUE_NOTICE } from "./nfe-key-field";
import { useDraftUser } from "./draft-user";
import { offlineMessageOrThrow, QUEUED_MESSAGE } from "./offline-draft";
import { PaymentFields } from "./payment-fields";
import { ReceiptOptions, ReceiptQuickActions } from "./receipt-options";
import { photosError, useReceiptPhotos } from "./use-receipt-photos";

const FIELD_INPUT_SELECTOR: Record<string, string> = {
  amountCents: '[name="amount"]',
  occurredOn: '[name="occurredOn"]',
  description: '[name="description"]',
  categoryId: '[name="categoryId"]',
  paid: '[name="paid"]',
  dueOn: '[name="dueOn"]:not([type="hidden"])',
  installments: '[name="installments"]',
  counterparty: '[name="counterparty"]',
  notes: '[name="notes"]',
};

export interface ExpenseFormValues {
  id?: string;
  categoryId?: string;
  occurredOn: string;
  amount: string;
  description: string;
  counterparty: string;
  notes: string;
  paid?: boolean;
  /** Vou pagar aos poucos: o total entra agora e os pagamentos são registrados na tela da despesa. */
  partial?: boolean;
  dueOn?: string;
  installmentNumber?: number;
  installmentCount?: number;
}

export function ExpenseForm({
  workId,
  categories,
  counterparties,
  values,
  receipts = [],
  canDelete = true,
  paymentIsPrimary = false,
  canMarkPaid = true,
}: {
  workId: string;
  categories: CategoryOption[];
  counterparties: string[];
  values: ExpenseFormValues;
  receipts?: { id: string; url: string; mimeType: string }[];
  /** Excluir despesa e remover nota: só o dono (o lançador só cria e edita). */
  canDelete?: boolean;
  /** Despesa parcial com saldo: o CTA primário é "Registrar pagamento" (acima), então salvar vira secundário. */
  paymentIsPrimary?: boolean;
  /** Quem lança não marca como paga: o estado inicial é "a pagar". */
  canMarkPaid?: boolean;
}) {
  const router = useRouter();
  const userId = useDraftUser();
  const listHref = `/obras/${workId}/despesas`;
  const [state, save, saving] = useActionState<ActionState, FormData>((prev, body) => saveOrQueue(userId, prev, body), {});
  const amountRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const [amount, setAmount] = useState(values.amount);
  const [occurredOn, setOccurredOn] = useState(values.occurredOn);
  const [description, setDescription] = useState(values.description);
  const [counterparty, setCounterparty] = useState(values.counterparty);
  const [notes, setNotes] = useState(values.notes);
  const [categoryId, setCategoryId] = useState(values.categoryId ?? categories[0]?.id ?? "");
  const [paid, setPaid] = useState(values.paid ?? canMarkPaid);
  const [partial, setPartial] = useState(values.partial ?? false);
  const [dueOn, setDueOn] = useState(values.dueOn ?? (canMarkPaid ? "" : values.occurredOn));
  const [installments, setInstallments] = useState("1");
  const [transcript, setTranscript] = useState("");
  const [aiFilled, setAiFilled] = useState<string[]>([]);
  const [scanError, setScanError] = useState("");
  const [nfeText, setNfeText] = useState("");
  const [nfeNotice, setNfeNotice] = useState("");
  const optionsOpen = useStickyOpen(Boolean(counterparty || notes));
  const [scanning, startScan] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const creationKeyRef = useRef<string | undefined>(undefined);
  const fieldRevisions = useRef<Record<string, number>>({});
  const scanRequest = useRef(0);
  const voiceGeneration = useRef(0);
  const [intent, setIntent] = useState("save");
  // readReceipt is a function declaration below (hoisted); the hook always calls its latest version.
  const photos = useReceiptPhotos(readReceipt);
  const [reviewed, setReviewed] = useState<ActionState | null>(null);
  const latestValuesRef = useRef({ amount, occurredOn, description, counterparty, dueOn });
  useEffect(() => {
    latestValuesRef.current = { amount, occurredOn, description, counterparty, dueOn };
  });

  // After "saved but photo failed" the expense exists: resubmitting must edit it, not duplicate it,
  // even after a later error. After "Salvar e lançar outra" the next submit is a new expense.
  const [retryId, setRetryId] = useState<string | undefined>(undefined);
  const expenseId = values.id ?? retryId;
  const editing = Boolean(expenseId);
  // Retry of a saved purchase: amount and payment stay as saved (installments go along so the server refuses to rewrite installment 1).
  const retrying = editing && !values.id;
  const labor = categories.find((category) => category.id === categoryId)?.kind === "labor";
  const duplicate = state.duplicate && reviewed !== state ? state.duplicate : undefined;

  // Focus Valor on open only with a mouse: on a phone the keyboard would cover the photo and voice shortcuts.
  useEffect(() => {
    if (!editing && window.matchMedia("(pointer: fine)").matches) amountRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  useEffect(() => {
    if (state.success) {
      triggerHaptic("success");
      if (!state.again) router.push(listHref);
    }
  }, [state, router, listHref]);

  // "Salvar e lançar outra": clear the fields during render (keeps category and date)...
  const [handled, setHandled] = useState(state);
  if (handled !== state) {
    setHandled(state);
    setRetryId(retryExpenseId(retryId, state));
    if (state.again || state.queued) {
      setAmount("");
      setDescription("");
      setCounterparty("");
      setNotes("");
      setPaid(canMarkPaid);
      setPartial(false);
      setDueOn(canMarkPaid ? "" : occurredOn);
      setInstallments("1");
      setTranscript("");
      setAiFilled([]);
      setScanError("");
      setNfeText("");
      setNfeNotice("");
      photos.clear();
    }
  }
  // ...and the DOM-only parts afterwards.
  useEffect(() => {
    if (!state.again && !state.queued) return;
    creationKeyRef.current = undefined;
    scanRequest.current += 1;
    voiceGeneration.current += 1;
    if (fileRef.current) fileRef.current.value = "";
    if (state.again || window.matchMedia("(pointer: fine)").matches) amountRef.current?.focus();
  }, [state]);

  useEffect(() => {
    if (!state.error || state.duplicate) return;
    const form = formRef.current;
    for (const field of Object.keys(state.fieldErrors ?? {})) {
      const selector = FIELD_INPUT_SELECTOR[field];
      const target = selector ? form?.querySelector<HTMLElement>(selector) : null;
      if (target && !target.matches('[type="hidden"]')) {
        target.focus();
        target.scrollIntoView({ block: "center" });
        return;
      }
    }
    document.getElementById("expense-error")?.scrollIntoView({ block: "center" });
  }, [state]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter, false);
  }

  // `confirmDuplicate` = "Salvar mesmo assim": não é botão submit, então o Enter nunca o aciona.
  function send(form: HTMLFormElement, submitter: HTMLElement | null, confirmDuplicate: boolean) {
    if (photos.preparingPhotos) return;
    if (photos.photoError) {
      document.getElementById("photo-error")?.scrollIntoView({ block: "center" });
      return;
    }
    // FormData built here (not via `action`) so React does not reset the form: the photos survive an error.
    const body = new FormData(form, submitter);
    if (!expenseId || creationKeyRef.current) body.set("creationKey", creationKeyRef.current ??= crypto.randomUUID());
    // Safari < 16.4 / Chrome < 112 ignore the submitter argument.
    if (submitter instanceof HTMLButtonElement && submitter.name) body.set(submitter.name, submitter.value);
    if (confirmDuplicate) body.set("confirmDuplicate", "1");
    // "Salvar mesmo assim" repeats the intent of the submit that hit the duplicate warning.
    if (body.get("confirmDuplicate") === "1") body.set("intent", intent);
    else setIntent(body.get("intent") === "another" ? "another" : "save");
    startTransition(() => save(body));
  }

  // Every programmatic write bumps the fields it touches, so a pending voice or receipt result skips them.
  function bump(...fields: string[]) {
    for (const field of fields) fieldRevisions.current[field] = (fieldRevisions.current[field] ?? 0) + 1;
  }

  function applyOccurredOn(nextDate: string) {
    const { occurredOn: prevOccurred, dueOn: prevDue } = latestValuesRef.current;
    setOccurredOn(nextDate);
    if (!canMarkPaid && !editing && (!prevDue || prevDue === prevOccurred)) {
      setDueOn(nextDate);
    }
  }

  function handlePick(event: ChangeEvent<HTMLInputElement>) {
    scanRequest.current += 1;
    setScanError("");
    void photos.onPick(event);
  }

  function readReceipt() {
    const selected = Array.from(fileRef.current?.files ?? []);
    if (!selected.length || photosError(selected)) return;
    const file = selected[0];
    const request = ++scanRequest.current;
    const revisions = { ...fieldRevisions.current };
    const unchanged = (field: string) => revisions[field] === fieldRevisions.current[field];
    setScanError("");
    const body = new FormData();
    body.set("file", file);
    startScan(async () => {
      const result = await scanReceiptAction(body).catch((error: unknown) => ({ ok: false as const, error: offlineMessageOrThrow(error) }));
      if (request !== scanRequest.current) return;
      if (!result.ok) {
        setScanError(result.error);
        return;
      }
      const filled: string[] = [];
      const current = latestValuesRef.current;
      const { totalCents, issueDate, description: summary, counterpartyName } = result.data;
      if (unchanged("amount") && !current.amount.trim()) { setAmount(centsToInput(totalCents)); filled.push("amount"); }
      if (unchanged("occurredOn") && issueDate && current.occurredOn === values.occurredOn) { applyOccurredOn(issueDate); filled.push("occurredOn"); }
      if (unchanged("description") && summary && !current.description.trim()) { setDescription(summary); filled.push("description"); }
      if (unchanged("counterparty") && counterpartyName && !current.counterparty.trim()) { setCounterparty(counterpartyName); filled.push("counterparty"); }
      bump(...filled);
      if (filled.length) triggerHaptic("light");
      setAiFilled(filled);
    });
  }

  function prepareVoiceResult() {
    const revisions = { ...fieldRevisions.current };
    const request = voiceGeneration.current;
    const unchanged = (field: string) => revisions[field] === fieldRevisions.current[field];
    return (data: VoiceExpenseData) => {
      if (request !== voiceGeneration.current) return;
      const filled: string[] = [];
      const current = latestValuesRef.current;
      setTranscript(data.transcript);
      if (unchanged("amount") && data.amountCents && !current.amount.trim()) { setAmount(centsToInput(data.amountCents)); filled.push("amount"); }
      if (unchanged("occurredOn") && data.occurredOn && current.occurredOn === values.occurredOn) { applyOccurredOn(data.occurredOn); filled.push("occurredOn"); }
      if (unchanged("description") && data.description && !current.description.trim()) { setDescription(data.description); filled.push("description"); }
      if (unchanged("counterparty") && data.counterparty && !current.counterparty.trim()) { setCounterparty(data.counterparty); filled.push("counterparty"); }
      if (unchanged("categoryId") && data.categoryId) { setCategoryId(data.categoryId); filled.push("categoryId"); }
      bump(...filled);
      if (filled.length) triggerHaptic("light");
      setAiFilled(filled);
    };
  }

  function fillFromNfeKey(nfe: NfeKey) {
    setNfeText(nfe.key);
    bump("notes");
    setNotes((current) => notesWithNfeKey(current, nfe.key));
    const currentOccurredOn = latestValuesRef.current.occurredOn;
    if (!values.id && currentOccurredOn === values.occurredOn) {
      const nextDate = dateForNfeMonth(currentOccurredOn, nfe.issueMonth);
      bump("occurredOn");
      applyOccurredOn(nextDate);
    }
    setNfeNotice(NFE_VALUE_NOTICE);
  }

  const hint = (field: string) => (aiFilled.includes(field) ? <p className="text-xs text-[var(--muted)]">Preenchido automaticamente. Confira.</p> : null);

  return (
    <Card className="expense-form-card grid gap-3 p-3.5 sm:p-5">
      <form className="relative grid gap-3" onSubmit={submit} ref={formRef} onChange={(event) => {
        const target = event.nativeEvent.target;
        if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement)) return;
        const name = target.name;
        fieldRevisions.current[name] = (fieldRevisions.current[name] ?? 0) + 1;
      }}>
        <input name="workId" type="hidden" value={workId} />
        {expenseId ? <input name="id" type="hidden" value={expenseId} /> : null}

        <p className="text-sm font-semibold empty:absolute" role="status">{state.again ? "Despesa salva." : state.queued ? QUEUED_MESSAGE : ""}</p>

        {aiFilled.length > 0 ? (
          <div className="flex items-center gap-1.5 rounded-xl border border-[var(--action)] bg-[var(--surface-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)]" role="status">
            <Sparkles aria-hidden="true" size={14} />
            <span>{aiFilled.length} {aiFilled.length === 1 ? "campo preenchido" : "campos preenchidos"} pela nota ou áudio. Confira antes de salvar.</span>
          </div>
        ) : null}

        <ReceiptQuickActions
          fileRef={fileRef}
          onPick={handlePick}
          photos={photos}
          prepareVoiceResult={prepareVoiceResult}
          scanError={scanError}
          scanning={scanning}
          transcript={transcript}
          workId={workId}
        />

        <div className="grid grid-cols-1 min-[360px]:grid-cols-[1fr_1.15fr] lg:grid-cols-2 gap-3 max-lg:gap-2">
          <div className="grid gap-1 min-w-0">
            <FieldLabel htmlFor="amount">Valor (R$)</FieldLabel>
            <div className="expense-amount">
              <span aria-hidden="true">R$</span>
              <Input
                enterKeyHint="next"
                id="amount"
                inputMode="decimal"
                {...fieldErrorProps(state, "amountCents", "expense-error")} name="amount"
                onBlur={() => {
                  // "2" -> "2,00"; text the server parser rejects stays as typed so the error still shows.
                  const cents = brlToCents(amount);
                  if (!retrying && Number.isFinite(cents) && cents > 0) setAmount(centsToInput(cents));
                }}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                readOnly={retrying}
                ref={amountRef}
                required
                value={amount}
              />
            </div>
            {hint("amount")}
          </div>

          <div className="grid gap-1 min-w-0">
            <FieldLabel htmlFor="occurredOn">Data</FieldLabel>
            <Input id="occurredOn" {...fieldErrorProps(state, "occurredOn", "expense-error")} name="occurredOn" onChange={(e) => applyOccurredOn(e.target.value)} required type="date" value={occurredOn} />
            {hint("occurredOn")}
          </div>
        </div>

        <div className="grid gap-1 min-w-0">
          <FieldLabel htmlFor="description">Descrição</FieldLabel>
          <Input autoCapitalize="sentences" autoCorrect="on" enterKeyHint="next" id="description" maxLength={200} {...fieldErrorProps(state, "description", "expense-error")} name="description" onChange={(e) => setDescription(e.target.value)} placeholder="Ex.: cimento, diária do pedreiro" required value={description} />
          {hint("description")}
        </div>

        <div className="grid gap-1 min-w-0">
          <CategoryPicker state={state} categories={categories} onChange={setCategoryId} value={categoryId} />
          {hint("categoryId")}
        </div>
        {labor ? <LaborCalculator onUse={(value) => { bump("amount"); setAmount(value); }} /> : null}

        {retrying ? (
          <>
            <input name="paid" type="hidden" value={partial ? "p" : paid ? "1" : "0"} />
            {!paid || partial ? <input name="dueOn" type="hidden" value={dueOn} /> : null}
            {!paid && Number(installments) > 1 ? <input name="installments" type="hidden" value={installments} /> : null}
          </>
        ) : (
          <PaymentFields
            state={state}
            amount={amount}
            dueOn={dueOn}
            editing={editing}
            installmentLabel={values.installmentNumber && values.installmentCount ? `Parcela ${values.installmentNumber} de ${values.installmentCount}.` : undefined}
            installments={installments}
            onDueOnChange={setDueOn}
            onInstallmentsChange={setInstallments}
            onPaidChange={setPaid}
            onPartialChange={setPartial}
            paid={paid}
            partial={partial}
            wasPaid={editing && (values.paid ?? false) && !(values.partial ?? false)}
            canMarkPaid={canMarkPaid}
          />
        )}

        <ReceiptOptions
          canDelete={canDelete}
          fileRef={fileRef}
          onPick={handlePick}
          nfe={{ text: nfeText, notice: nfeNotice, onKey: fillFromNfeKey, onChange: (value) => { setNfeText(value); setNfeNotice(""); } }}
          onRead={readReceipt}
          open={receipts.length > 0 || Boolean(photos.photoError || scanError)}
          photos={photos}
          receipts={receipts}
          scanning={scanning}
          workId={workId}
        />

        <details className="expense-options" open={optionsOpen ? true : undefined}>
          <summary><Store aria-hidden="true" size={18} />Fornecedor e observação</summary>
          <div className="grid gap-3 pt-2">
            <div className="grid gap-1 min-w-0">
              <FieldLabel htmlFor="counterparty">Fornecedor ou profissional</FieldLabel>
              <Input autoCapitalize="words" id="counterparty" list="counterparty-options" maxLength={150} {...fieldErrorProps(state, "counterparty", "expense-error")} name="counterparty" onChange={(e) => setCounterparty(e.target.value)} value={counterparty} />
              <datalist id="counterparty-options">
                {counterparties.map((name) => <option key={name} value={name} />)}
              </datalist>
              {counterparties.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1" aria-label="Sugestões de fornecedores recentes">
                  {counterparties.slice(0, 5).map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => {
                        bump("counterparty");
                        setCounterparty(name);
                      }}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center px-3 py-1.5 rounded-full border border-[var(--line)] bg-[var(--surface-soft)] text-xs font-medium text-[var(--muted)] hover:border-[var(--action)] hover:text-[var(--text)] transition-colors"
                    >
                      {name}
                    </button>
                  ))}
                </div>
              ) : null}
              {hint("counterparty")}
            </div>

            <div className="grid gap-1 min-w-0">
              <FieldLabel htmlFor="notes">Observação</FieldLabel>
              <textarea autoCapitalize="sentences" className="ui-input" id="notes" maxLength={500} {...fieldErrorProps(state, "notes", "expense-error")} name="notes" onChange={(e) => setNotes(e.target.value)} rows={2} value={notes} />
            </div>

          </div>
        </details>

        {duplicate ? (
          <DuplicateNotice
            description={duplicate.description}
            message={state.error}
            onConfirm={() => {
              if (formRef.current) send(formRef.current, null, true);
            }}
            onReview={() => {
              setReviewed(state);
              amountRef.current?.focus();
            }}
            saving={saving}
          />
        ) : state.error ? (
          <>
            <FieldMessages state={state} id="expense-error" />
            <FieldError id="expense-error">{state.error}</FieldError>
          </>
        ) : null}

        {/* Direct child of the form so it stays at the bottom without covering fields on scroll. */}
        <div className={`expense-actions grid gap-2 ${editing ? "" : "min-[360px]:grid-cols-[1.15fr_1fr]"} sm:flex sm:items-center`}>
          <Button className="w-full sm:w-auto" disabled={saving || photos.preparingPhotos} type="submit" variant={paymentIsPrimary ? "secondary" : "primary"}>
            {saving ? "Salvando…" : photos.preparingPhotos ? "Preparando fotos…" : "Salvar despesa"}
          </Button>
          {!editing ? (
            <Button className="w-full sm:w-auto expense-save-another" disabled={saving || photos.preparingPhotos} name="intent" type="submit" value="another" variant="secondary">
              Salvar e lançar outra
            </Button>
          ) : null}
          {/* No celular o "Voltar para despesas" do cabeçalho já cancela: sem terceira linha de botão. */}
          <Button className="w-full sm:w-auto sm:ml-auto expense-cancel" onClick={() => router.push(listHref)} type="button" variant="quiet">
            Cancelar
          </Button>
        </div>
      </form>

      {values.id && canDelete ? <DeleteExpenseForm expenseId={values.id} workId={workId} /> : null}
    </Card>
  );
}
