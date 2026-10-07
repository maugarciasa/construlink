"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, ScanLine, Trash2 } from "lucide-react";
import { Button, Card, ConfirmDialog, FieldError, FieldLabel, Input } from "@/components/ui";
import { centsToInput } from "@/lib/format";
import { scanReceiptAction, type VoiceExpenseData } from "@/modules/assistant/actions";
import type { ActionState } from "@/modules/shared/result";
import { deleteExpenseAction, saveExpenseAction } from "./actions";
import { VoiceRecorder } from "./voice-recorder";

export interface ExpenseFormValues {
  id?: string;
  categoryId?: string;
  occurredOn: string;
  amount: string;
  description: string;
  counterparty: string;
  notes: string;
}

export function ExpenseForm({
  workId,
  categories,
  counterparties,
  values,
  receipts = [],
}: {
  workId: string;
  categories: { id: string; name: string }[];
  counterparties: string[];
  values: ExpenseFormValues;
  receipts?: { id: string; url: string; mimeType: string }[];
}) {
  const router = useRouter();
  const listHref = `/obras/${workId}/despesas`;
  const [state, save, saving] = useActionState<ActionState, FormData>(saveExpenseAction, {});
  const [deleteState, remove, deleting] = useActionState<ActionState, FormData>(deleteExpenseAction, {});
  const deleteForm = useRef<HTMLFormElement>(null);

  const [amount, setAmount] = useState(values.amount);
  const [occurredOn, setOccurredOn] = useState(values.occurredOn);
  const [description, setDescription] = useState(values.description);
  const [counterparty, setCounterparty] = useState(values.counterparty);
  const [categoryId, setCategoryId] = useState(values.categoryId ?? categories[0]?.id ?? "");
  const [transcript, setTranscript] = useState("");
  const [aiFilled, setAiFilled] = useState<string[]>([]);
  const [scanError, setScanError] = useState("");
  const [scanning, startScan] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");

  // After "saved but photo failed" the expense exists: resubmitting must edit it, not duplicate it.
  const expenseId = values.id ?? state.id;

  useEffect(() => {
    if (state.success) router.push(listHref);
  }, [state, router, listHref]);

  function readReceipt() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setScanError("");
    const body = new FormData();
    body.set("file", file);
    startScan(async () => {
      const result = await scanReceiptAction(body);
      if (!result.ok) {
        setScanError(result.error);
        return;
      }
      const filled: string[] = [];
      const { totalCents, issueDate, description: summary, counterpartyName } = result.data;
      if (!amount.trim()) { setAmount(centsToInput(totalCents)); filled.push("amount"); }
      if (issueDate && occurredOn === values.occurredOn) { setOccurredOn(issueDate); filled.push("occurredOn"); }
      if (summary && !description.trim()) { setDescription(summary); filled.push("description"); }
      if (counterpartyName && !counterparty.trim()) { setCounterparty(counterpartyName); filled.push("counterparty"); }
      setAiFilled(filled);
    });
  }

  function fillFromVoice(data: VoiceExpenseData) {
    const filled: string[] = [];
    setTranscript(data.transcript);
    if (data.amountCents && !amount.trim()) { setAmount(centsToInput(data.amountCents)); filled.push("amount"); }
    if (data.occurredOn && occurredOn === values.occurredOn) { setOccurredOn(data.occurredOn); filled.push("occurredOn"); }
    if (data.description && !description.trim()) { setDescription(data.description); filled.push("description"); }
    if (data.counterparty && !counterparty.trim()) { setCounterparty(data.counterparty); filled.push("counterparty"); }
    if (data.categoryId) { setCategoryId(data.categoryId); filled.push("categoryId"); }
    setAiFilled(filled);
  }

  const hint = (field: string) => (aiFilled.includes(field) ? <p className="text-xs text-[var(--muted)]">Preenchido pela leitura da nota. Confira.</p> : null);

  return (
    <Card className="grid gap-4">
      <form action={save} className="grid gap-4">
        <input name="workId" type="hidden" value={workId} />
        {expenseId ? <input name="id" type="hidden" value={expenseId} /> : null}

        <VoiceRecorder onResult={fillFromVoice} workId={workId} />
        {transcript ? <p className="text-sm text-[var(--muted)]">Entendi: “{transcript}”. Confira os campos antes de salvar.</p> : null}

        <div className="grid gap-2 rounded-xl border border-[var(--line)] p-3">
          <FieldLabel htmlFor="receipt">Foto da nota (opcional)</FieldLabel>
          <p className="text-xs text-[var(--muted)]">A leitura começa assim que a foto é escolhida.</p>
          <Input
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="peer sr-only"
            id="receipt"
            name="receipt"
            onChange={(event) => {
              const picked = event.target.files?.[0];
              setFileName(picked?.name ?? "");
              setScanError("");
              if (picked) readReceipt();
            }}
            ref={fileRef}
            type="file"
          />
          <label className="ui-button ui-button-secondary w-full cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)]" htmlFor="receipt">
            <Camera aria-hidden="true" size={18} />
            <span className="min-w-0 truncate">{fileName || "Fotografar ou escolher a nota"}</span>
          </label>
          {fileName ? (
            <Button disabled={scanning} onClick={readReceipt} type="button" variant="quiet">
              <ScanLine aria-hidden="true" size={16} />
              <span>{scanning ? "Lendo a nota…" : "Ler a nota de novo"}</span>
            </Button>
          ) : null}
          {scanError ? <FieldError id="scan-error">{scanError}</FieldError> : null}
          {receipts.length ? (
            <ul className="flex flex-wrap gap-3 text-sm">
              {receipts.map((receipt, index) => (
                <li key={receipt.id}>
                  <a className="font-semibold text-[var(--action)]" href={receipt.url} rel="noreferrer" target="_blank">
                    Ver nota {index + 1}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="amount">Valor (R$)</FieldLabel>
            <Input id="amount" inputMode="decimal" name="amount" onChange={(e) => setAmount(e.target.value)} placeholder="0,00" required value={amount} />
            {hint("amount")}
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="occurredOn">Data</FieldLabel>
            <Input id="occurredOn" name="occurredOn" onChange={(e) => setOccurredOn(e.target.value)} required type="date" value={occurredOn} />
            {hint("occurredOn")}
          </div>
        </div>

        <div className="grid gap-1.5">
          <FieldLabel htmlFor="description">Descrição</FieldLabel>
          <Input id="description" maxLength={200} name="description" onChange={(e) => setDescription(e.target.value)} required value={description} />
          {hint("description")}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="categoryId">Categoria</FieldLabel>
            <select id="categoryId" name="categoryId" onChange={(e) => setCategoryId(e.target.value)} required value={categoryId}>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
            {hint("categoryId")}
          </div>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="counterparty">Fornecedor ou profissional</FieldLabel>
            <Input id="counterparty" list="counterparty-options" maxLength={150} name="counterparty" onChange={(e) => setCounterparty(e.target.value)} value={counterparty} />
            <datalist id="counterparty-options">
              {counterparties.map((name) => <option key={name} value={name} />)}
            </datalist>
            {hint("counterparty")}
          </div>
        </div>

        <div className="grid gap-1.5">
          <FieldLabel htmlFor="notes">Observação</FieldLabel>
          <Input defaultValue={values.notes} id="notes" maxLength={500} name="notes" />
        </div>

        {state.error ? <FieldError id="expense-error">{state.error}</FieldError> : null}

        <div className="grid gap-2 sm:flex sm:justify-between">
          <Button className="w-full sm:w-auto" disabled={saving} type="submit" variant="primary">{saving ? "Salvando…" : "Salvar despesa"}</Button>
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
