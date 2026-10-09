"use client";

import { startTransition, useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Camera, ScanLine, Trash2 } from "lucide-react";
import { Button, Card, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
import { centsToInput } from "@/lib/format";
import { scanReceiptAction, type VoiceExpenseData } from "@/modules/assistant/actions";
import type { ActionState } from "@/modules/shared/result";
import { deleteExpenseAction, saveExpenseAction } from "./actions";
import { CategoryPicker, LaborCalculator, type CategoryOption } from "./category-picker";
import { MAX_REQUEST_PHOTO_BYTES, retryExpenseId } from "./form-helpers";
import type { NfeKey } from "./nfe-key";
import { NFE_VALUE_NOTICE, NfeKeyField } from "./nfe-key-field";
import { useDraftUser } from "./draft-user";
import { draftFromFormData, EDIT_OFFLINE_MESSAGE, isNetworkFailure, offlineDecision, PHOTOS_OFFLINE_MESSAGE, QUEUED_MESSAGE } from "./offline-draft";
import { enqueueDraft } from "./offline-queue";
import { PaymentFields } from "./payment-fields";
import { ReceiptList } from "./receipt-list";
import { MAX_RECEIPT_FILES } from "./receipt-limits";
import { shrinkPhoto } from "./shrink-photo";
import { VoiceRecorder } from "./voice-recorder";


export interface ExpenseFormValues {
  id?: string;
  categoryId?: string;
  occurredOn: string;
  amount: string;
  description: string;
  counterparty: string;
  notes: string;
  paid?: boolean;
  dueOn?: string;
  installmentNumber?: number;
  installmentCount?: number;
}

function photosError(files: File[]) {
  if (files.length > MAX_RECEIPT_FILES) return `Escolha no máximo ${MAX_RECEIPT_FILES} fotos.`;
  if (files.reduce((sum, file) => sum + file.size, 0) > MAX_REQUEST_PHOTO_BYTES) return "As fotos juntas passam de 15 MiB. Escolha menos fotos.";
  return "";
}

// Sem sinal: despesa nova só de texto vira rascunho no aparelho; com foto ou em edição, só avisa.
async function saveOrQueue(userId: string | null, prev: ActionState, formData: FormData): Promise<ActionState> {
  async function offline(): Promise<ActionState> {
    const decision = offlineDecision(formData);
    if (decision === "photos") return { error: PHOTOS_OFFLINE_MESSAGE };
    if (decision === "edit") return { error: EDIT_OFFLINE_MESSAGE };
    try {
      if (!userId) return { error: EDIT_OFFLINE_MESSAGE };
      await enqueueDraft(userId, draftFromFormData(formData));
      return { queued: true };
    } catch {
      return { error: EDIT_OFFLINE_MESSAGE };
    }
  }
  if (!navigator.onLine) return offline();
  try {
    return await saveExpenseAction(prev, formData);
  } catch (error) {
    if (isNetworkFailure(error, navigator.onLine)) return offline();
    throw error;
  }
}

export function ExpenseForm({
  workId,
  categories,
  counterparties,
  values,
  receipts = [],
}: {
  workId: string;
  categories: CategoryOption[];
  counterparties: string[];
  values: ExpenseFormValues;
  receipts?: { id: string; url: string; mimeType: string }[];
}) {
  const router = useRouter();
  const userId = useDraftUser();
  const listHref = `/obras/${workId}/despesas`;
  const [state, save, saving] = useActionState<ActionState, FormData>((prev, body) => saveOrQueue(userId, prev, body), {});
  const [deleteState, remove, deleting] = useActionState<ActionState, FormData>(deleteExpenseAction, {});
  const deleteForm = useRef<HTMLFormElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  const [amount, setAmount] = useState(values.amount);
  const [occurredOn, setOccurredOn] = useState(values.occurredOn);
  const [description, setDescription] = useState(values.description);
  const [counterparty, setCounterparty] = useState(values.counterparty);
  const [notes, setNotes] = useState(values.notes);
  const [categoryId, setCategoryId] = useState(values.categoryId ?? categories[0]?.id ?? "");
  const [paid, setPaid] = useState(values.paid ?? true);
  const [dueOn, setDueOn] = useState(values.dueOn ?? "");
  const [installments, setInstallments] = useState("1");
  const [transcript, setTranscript] = useState("");
  const [aiFilled, setAiFilled] = useState<string[]>([]);
  const [scanError, setScanError] = useState("");
  const [nfeText, setNfeText] = useState("");
  const [nfeNotice, setNfeNotice] = useState("");
  const [scanning, startScan] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const creationKeyRef = useRef<string | undefined>(undefined);
  const fieldRevisions = useRef<Record<string, number>>({});
  const scanRequest = useRef(0);
  const voiceGeneration = useRef(0);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const photoPick = useRef(0);
  const [intent, setIntent] = useState("save");
  const [reviewed, setReviewed] = useState<ActionState | null>(null);

  // After "saved but photo failed" the expense exists: resubmitting must edit it, not duplicate it,
  // even after a later error. After "Salvar e lançar outra" the next submit is a new expense.
  const [retryId, setRetryId] = useState<string | undefined>(undefined);
  const expenseId = values.id ?? retryId;
  const editing = Boolean(expenseId);
  // Retry of a saved purchase: amount and payment stay as saved (installments go along so the server refuses to rewrite installment 1).
  const retrying = editing && !values.id;
  const labor = categories.find((category) => category.id === categoryId)?.kind === "labor";
  const duplicate = state.duplicate && reviewed !== state ? state.duplicate : undefined;

  useEffect(() => {
    if (state.success && !state.again) router.push(listHref);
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
      setPaid(true);
      setDueOn("");
      setInstallments("1");
      setTranscript("");
      setAiFilled([]);
      setScanError("");
      setNfeText("");
      setNfeNotice("");
      setFileNames([]);
      setPhotoError("");
    }
  }
  // ...and the DOM-only parts afterwards.
  useEffect(() => {
    if (!state.again && !state.queued) return;
    creationKeyRef.current = undefined;
    scanRequest.current += 1;
    voiceGeneration.current += 1;
    if (fileRef.current) fileRef.current.value = "";
    amountRef.current?.focus();
  }, [state]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (photoError || preparingPhotos) return;
    // FormData built here (not via `action`) so React does not reset the form: the photos survive an error.
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const body = new FormData(event.currentTarget, submitter);
    if (!expenseId || creationKeyRef.current) body.set("creationKey", creationKeyRef.current ??= crypto.randomUUID());
    // Safari < 16.4 / Chrome < 112 ignore the submitter argument.
    if (submitter instanceof HTMLButtonElement && submitter.name) body.set(submitter.name, submitter.value);
    // "Salvar mesmo assim" repeats the intent of the submit that hit the duplicate warning.
    if (body.get("confirmDuplicate") === "1") body.set("intent", intent);
    else setIntent(body.get("intent") === "another" ? "another" : "save");
    startTransition(() => save(body));
  }

  function readReceipt() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    const request = ++scanRequest.current;
    const revisions = { ...fieldRevisions.current };
    const unchanged = (field: string) => revisions[field] === fieldRevisions.current[field];
    setScanError("");
    const body = new FormData();
    body.set("file", file);
    startScan(async () => {
      const result = await scanReceiptAction(body);
      if (request !== scanRequest.current) return;
      if (!result.ok) {
        setScanError(result.error);
        return;
      }
      const filled: string[] = [];
      const { totalCents, issueDate, description: summary, counterpartyName } = result.data;
      if (unchanged("amount") && !amount.trim()) { setAmount(centsToInput(totalCents)); filled.push("amount"); }
      if (unchanged("occurredOn") && issueDate && occurredOn === values.occurredOn) { setOccurredOn(issueDate); filled.push("occurredOn"); }
      if (unchanged("description") && summary && !description.trim()) { setDescription(summary); filled.push("description"); }
      if (unchanged("counterparty") && counterpartyName && !counterparty.trim()) { setCounterparty(counterpartyName); filled.push("counterparty"); }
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
      setTranscript(data.transcript);
      if (unchanged("amount") && data.amountCents && !amount.trim()) { setAmount(centsToInput(data.amountCents)); filled.push("amount"); }
      if (unchanged("occurredOn") && data.occurredOn && occurredOn === values.occurredOn) { setOccurredOn(data.occurredOn); filled.push("occurredOn"); }
      if (unchanged("description") && data.description && !description.trim()) { setDescription(data.description); filled.push("description"); }
      if (unchanged("counterparty") && data.counterparty && !counterparty.trim()) { setCounterparty(data.counterparty); filled.push("counterparty"); }
      if (unchanged("categoryId") && data.categoryId) { setCategoryId(data.categoryId); filled.push("categoryId"); }
      for (const field of filled) fieldRevisions.current[field] = (fieldRevisions.current[field] ?? 0) + 1;
      setAiFilled(filled);
    };
  }

  function fillFromNfeKey(nfe: NfeKey) {
    setNfeText(nfe.key);
    const line = `NF-e ${nfe.key}`;
    setNotes((current) => (!current.trim() || current.startsWith("NF-e ") ? line : `${current} · ${line}`));
    if (!values.id && occurredOn === values.occurredOn) setOccurredOn(`${nfe.issueMonth}-01`);
    setNfeNotice(NFE_VALUE_NOTICE);
  }

  const hint = (field: string) => (aiFilled.includes(field) ? <p className="text-xs text-[var(--muted)]">Preenchido pela leitura da nota. Confira.</p> : null);
  const photoLabel = fileNames.length > 1 ? `${fileNames.length} fotos: ${fileNames.join(", ")}` : fileNames[0];

  return (
    <Card className="grid gap-4">
      <form className="grid gap-4" onSubmit={submit} onChange={(event) => {
        const target = event.nativeEvent.target;
        if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement)) return;
        const name = target.name;
        fieldRevisions.current[name] = (fieldRevisions.current[name] ?? 0) + 1;
      }}>
        <input name="workId" type="hidden" value={workId} />
        {expenseId ? <input name="id" type="hidden" value={expenseId} /> : null}

        <p className="text-sm font-semibold empty:hidden" role="status">{state.again ? "Despesa salva." : state.queued ? QUEUED_MESSAGE : ""}</p>

        <div className="grid gap-1.5">
          <FieldLabel htmlFor="amount">Valor (R$)</FieldLabel>
          <Input
            autoFocus={!editing}
            id="amount"
            inputMode="decimal"
            name="amount"
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0,00"
            readOnly={retrying}
            ref={amountRef}
            required
            value={amount}
          />
          {hint("amount")}
        </div>

        <div className="grid gap-1.5">
          <FieldLabel htmlFor="description">Descrição</FieldLabel>
          <Input id="description" maxLength={200} name="description" onChange={(e) => setDescription(e.target.value)} required value={description} />
          {hint("description")}
        </div>

        <div className="grid gap-1.5">
          <CategoryPicker categories={categories} onChange={setCategoryId} value={categoryId} />
          {hint("categoryId")}
        </div>
        {labor ? <LaborCalculator onUse={setAmount} /> : null}

        <div className="grid gap-3 rounded-xl border border-[var(--line)] p-3">
          <p className="text-sm font-semibold">Preencher com foto ou voz</p>
          <VoiceRecorder prepareResult={prepareVoiceResult} workId={workId} />
          {transcript ? <p className="text-sm text-[var(--muted)]">Entendi: “{transcript}”. Confira os campos antes de salvar.</p> : null}

          <NfeKeyField notice={nfeNotice} onKey={fillFromNfeKey} onValueChange={(value) => { setNfeText(value); setNfeNotice(""); }} value={nfeText} />

          <div className="grid gap-2">
            <FieldLabel htmlFor="receipt">Foto da nota (opcional)</FieldLabel>
            <p className="text-xs text-[var(--muted)]">Até {MAX_RECEIPT_FILES} fotos. A leitura da primeira começa assim que ela é escolhida.</p>
            {/* plain <input>: .ui-input's width:100% beats sr-only and pushed the page sideways at 375px */}
            <input
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="peer sr-only"
              id="receipt"
              multiple
              name="receipt"
              onChange={async (event) => {
                const input = event.currentTarget;
                const picked = Array.from(input.files ?? []);
                const pick = ++photoPick.current;
                setFileNames(picked.map((file) => file.name));
                setScanError("");
                setPhotoError("");
                setPreparingPhotos(true);
                // Shrink once here: the reading and the save both send what the input holds.
                const photos = await Promise.all(picked.map(shrinkPhoto));
                if (pick !== photoPick.current) return;
                if (photos.some((photo, index) => photo !== picked[index])) {
                  const transfer = new DataTransfer();
                  for (const photo of photos) transfer.items.add(photo);
                  input.files = transfer.files;
                }
                setPreparingPhotos(false);
                setPhotoError(photosError(photos));
                if (photos.length) readReceipt();
              }}
              ref={fileRef}
              type="file"
            />
            <label className="ui-button ui-button-secondary w-full min-w-0 cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)]" htmlFor="receipt">
              <Camera aria-hidden="true" size={18} />
              <span className="min-w-0 truncate">{photoLabel || "Fotografar ou escolher a nota"}</span>
            </label>
            {fileNames.length ? (
              <Button disabled={scanning} onClick={readReceipt} type="button" variant="quiet">
                <ScanLine aria-hidden="true" size={16} />
                <span>{scanning ? "Lendo a nota…" : "Ler a nota de novo"}</span>
              </Button>
            ) : null}
            {photoError ? <FieldError id="photo-error">{photoError}</FieldError> : null}
            {scanError ? <FieldError id="scan-error">{scanError}</FieldError> : null}
            <ReceiptList receipts={receipts} workId={workId} />
          </div>
        </div>

        <div className="grid gap-1.5">
          <FieldLabel htmlFor="counterparty">Fornecedor ou profissional</FieldLabel>
          <Input id="counterparty" list="counterparty-options" maxLength={150} name="counterparty" onChange={(e) => setCounterparty(e.target.value)} value={counterparty} />
          <datalist id="counterparty-options">
            {counterparties.map((name) => <option key={name} value={name} />)}
          </datalist>
          {hint("counterparty")}
        </div>

        <div className="grid gap-1.5">
          <FieldLabel htmlFor="occurredOn">Data</FieldLabel>
          <Input id="occurredOn" name="occurredOn" onChange={(e) => setOccurredOn(e.target.value)} required type="date" value={occurredOn} />
          {hint("occurredOn")}
        </div>

        <div className="grid gap-1.5">
          <FieldLabel htmlFor="notes">Observação</FieldLabel>
          <Input id="notes" maxLength={500} name="notes" onChange={(e) => setNotes(e.target.value)} value={notes} />
        </div>

        {retrying ? (
          <>
            <input name="paid" type="hidden" value={paid ? "1" : "0"} />
            {!paid ? <input name="dueOn" type="hidden" value={dueOn} /> : null}
            {!paid && Number(installments) > 1 ? <input name="installments" type="hidden" value={installments} /> : null}
          </>
        ) : (
          <PaymentFields
            amount={amount}
            dueOn={dueOn}
            editing={editing}
            installmentLabel={values.installmentNumber && values.installmentCount ? `Parcela ${values.installmentNumber} de ${values.installmentCount}.` : undefined}
            installments={installments}
            onDueOnChange={setDueOn}
            onInstallmentsChange={setInstallments}
            onPaidChange={setPaid}
            paid={paid}
          />
        )}

        {duplicate ? (
          <div className="grid gap-3 rounded-xl border border-[var(--line)] p-3" role="alert">
            <p className="text-base">Já existe uma despesa igual neste dia: {duplicate.description}</p>
            <div className="grid gap-2 sm:flex">
              <Button className="w-full sm:w-auto" disabled={saving} name="confirmDuplicate" type="submit" value="1" variant="primary">Salvar mesmo assim</Button>
              <Button
                className="w-full sm:w-auto"
                onClick={() => {
                  setReviewed(state);
                  amountRef.current?.focus();
                }}
                type="button"
                variant="secondary"
              >
                Revisar
              </Button>
            </div>
          </div>
        ) : state.error ? (
          <FieldError id="expense-error">{state.error}</FieldError>
        ) : null}

        <div className="grid gap-2 sm:flex sm:justify-between">
          <div className="grid gap-2 sm:flex">
            <Button className="w-full sm:w-auto" disabled={saving || preparingPhotos} type="submit" variant="primary">{saving ? "Salvando…" : preparingPhotos ? "Preparando fotos…" : "Salvar despesa"}</Button>
            {!editing ? (
              <Button className="w-full sm:w-auto" disabled={saving || preparingPhotos} name="intent" type="submit" value="another" variant="secondary">
                Salvar e lançar outra
              </Button>
            ) : null}
          </div>
          <Button className="w-full sm:w-auto" onClick={() => router.push(listHref)} type="button" variant="secondary">Cancelar</Button>
        </div>
      </form>

      {values.id ? (
        <form
          action={remove}
          className="border-t border-[var(--line)] pt-4"
          ref={deleteForm}
        >
          <input name="workId" type="hidden" value={workId} />
          <input name="expenseId" type="hidden" value={values.id} />
          <ConfirmDialog
            confirmLabel="Excluir despesa"
            description="Não dá para desfazer."
            onConfirm={() => deleteForm.current?.requestSubmit()}
            title="Excluir esta despesa?"
            tone="danger"
            trigger={(open) => (
              <Button disabled={deleting} onClick={open} type="button" variant="danger">
                <Trash2 aria-hidden="true" size={15} />
                <span>Excluir despesa</span>
              </Button>
            )}
          />
          {deleteState.error ? <FieldError id="expense-delete-error">{deleteState.error}</FieldError> : null}
        </form>
      ) : null}
    </Card>
  );
}
