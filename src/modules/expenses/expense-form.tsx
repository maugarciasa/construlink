"use client";

import { startTransition, useActionState, useEffect, useLayoutEffect, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles, Store } from "lucide-react";
import { Button, Card, Disclosure, FieldError, FieldLabel, Input, LoadError } from "@/components/ui";
import { centsToInput, formatBRL } from "@/lib/format";
import { triggerHaptic } from "@/lib/haptics";
import { brlToCents } from "@/lib/form";
import { scanReceiptAction, type VoiceExpenseData } from "@/modules/assistant/actions";
import { fieldErrorProps } from "@/modules/shared/field-errors";
import { showNotice } from "@/modules/shared/notice";
import type { ActionState } from "@/modules/shared/result";
import { useStickyOpen } from "@/modules/shared/use-sticky-open";
import { CategoryPicker, LaborCalculator, type CategoryOption } from "./category-picker";
import { DeleteExpenseForm } from "./delete-expense-form";
import { useDraftUser } from "./draft-user";
import { DuplicateNotice } from "./duplicate-notice";
import {
  expenseDraftKey,
  hasDraftContent,
  readExpenseDraft,
  removeExpenseDraft,
  writeExpenseDraft,
  type ExpenseFieldsState,
  type ExpenseFormDraft,
} from "./expense-form-draft";
import { createEmptyItemRow, ExpenseItemsEditor } from "./expense-items-editor";
import { saveOrQueue } from "./expense-save";
import { retryExpenseId } from "./form-helpers";
import { dateForNfeMonth, notesWithNfeKey, type NfeKey } from "./nfe-key";
import { NFE_VALUE_NOTICE } from "./nfe-key-field";
import { offlineMessageOrThrow, PHOTOS_OFFLINE_MESSAGE, QUEUED_MESSAGE } from "./offline-draft";
import { PaymentFields } from "./payment-fields";
import {
  normalizeProductName,
  parseQuantityInput,
  quantityToInput,
  summarizeItemsDescription,
  type ExpenseItemDraftRow,
  type ExpenseItemSummary,
  type ProductCatalogEntry,
} from "./products";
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
  items: '[data-expense-items-editor] [aria-invalid="true"], [data-expense-items-editor] input',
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

function initialDraftRows(initialItems: readonly ExpenseItemSummary[]): ExpenseItemDraftRow[] {
  if (!initialItems.length) return [createEmptyItemRow("item-0")];
  return initialItems.map((item, index) => ({
    localKey: `item-${index}-${item.productId}`,
    productId: item.productId,
    productName: item.productName,
    quantity: quantityToInput(item.quantity),
    unit: item.unit,
    unitPrice: centsToInput(item.unitPriceCents),
    total: centsToInput(item.totalCents),
    lastEdited: "total",
  }));
}

function summarizeDraftRows(rows: readonly ExpenseItemDraftRow[]): string {
  return summarizeItemsDescription(
    rows.map((r) => {
      const qty = parseQuantityInput(r.quantity);
      return {
        productName: r.productName,
        quantity: Number.isFinite(qty) && qty > 0 ? qty : 0,
        unit: r.unit,
      };
    }),
  );
}

function sumDraftRowsCents(rows: readonly ExpenseItemDraftRow[]): number {
  let sum = 0;
  for (const r of rows) {
    const cents = brlToCents(r.total);
    if (Number.isSafeInteger(cents) && cents > 0) sum += cents;
  }
  return sum;
}

export function ExpenseForm({
  workId,
  categories,
  counterparties,
  recentCounterparties,
  products = [],
  initialItems: loadedItems = [],
  values,
  receipts = [],
  canDelete = true,
  paymentIsPrimary = false,
  canMarkPaid = true,
}: {
  workId: string;
  categories: CategoryOption[];
  counterparties: string[];
  /** Atalhos abaixo do campo: os últimos usados na obra. */
  recentCounterparties: string[];
  products?: ProductCatalogEntry[];
  /** `null` = a leitura falhou: o formulário não envia produtos, e os já salvos ficam como estão. */
  initialItems?: ExpenseItemSummary[] | null;
  values: ExpenseFormValues;
  receipts?: { id: string; url: string; mimeType: string }[];
  /** Excluir despesa e remover nota: só o dono (o lançador só cria e edita). */
  canDelete?: boolean;
  /** Despesa parcial com saldo: o CTA primário é "Registrar pagamento" (acima), então salvar vira secundário. */
  paymentIsPrimary?: boolean;
  /** Quem lança não marca como paga: o estado inicial é "a pagar". */
  canMarkPaid?: boolean;
}) {
  // Fixo na abertura: um refresh depois não preenche as linhas, e enviá-las vazias apagaria os produtos.
  const [itemsUnavailable] = useState(loadedItems === null);
  const initialItems = loadedItems ?? [];
  const router = useRouter();
  const userId = useDraftUser();
  const listHref = `/obras/${workId}/despesas`;
  const draftKey = !values.id && userId ? expenseDraftKey(userId, workId) : null;
  const [state, save, saving] = useActionState<ActionState, FormData>(async (prev, body) => {
    const result = await saveOrQueue(userId, prev, body);
    // Here and not only in an effect: whoever leaves while it saves must not find, later, the draft of an expense that exists.
    if (draftKey && (result.id || result.queued)) removeExpenseDraft(draftKey);
    return result;
  }, {});

  const amountRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const duplicateRef = useRef<HTMLDivElement>(null);

  const initialCategoryId = values.categoryId ?? categories[0]?.id ?? "";
  const initialCategoryKind = categories.find((c) => c.id === initialCategoryId)?.kind;
  const isChildInstallment = Boolean(values.installmentNumber && values.installmentNumber > 1);

  const [fields, setFields] = useState<ExpenseFieldsState>(() => ({
    amount: values.amount,
    occurredOn: values.occurredOn,
    description: values.description,
    counterparty: values.counterparty,
    notes: values.notes,
    categoryId: initialCategoryId,
    paid: values.paid ?? canMarkPaid,
    partial: values.partial ?? false,
    dueOn: values.dueOn ?? (canMarkPaid ? "" : values.occurredOn),
    installments: "1",
  }));
  const fieldsRef = useRef(fields);

  const [itemRows, setItemRows] = useState<ExpenseItemDraftRow[]>(() => initialDraftRows(initialItems));
  const itemRowsRef = useRef(itemRows);
  const [itemsMode, setItemsMode] = useState<"products" | "simple">(() => {
    if (isChildInstallment) return "simple";
    if (values.id) return initialItems.length > 0 ? "products" : "simple";
    return initialCategoryKind === "labor" ? "simple" : "products";
  });
  const [modeLocked, setModeLocked] = useState(() => Boolean(values.id));
  const [detailRequested, setDetailRequested] = useState(false);
  const [customDescription, setCustomDescription] = useState(() => {
    if (!values.id || initialItems.length === 0) return false;
    const auto = summarizeItemsDescription(initialItems);
    return Boolean(values.description && auto && values.description !== auto);
  });

  const [transcript, setTranscript] = useState("");
  const [aiFilled, setAiFilled] = useState<string[]>([]);
  const [aiNotice, setAiNotice] = useState("");
  const [scanError, setScanError] = useState("");
  const [nfeText, setNfeText] = useState("");
  const [nfeNotice, setNfeNotice] = useState("");
  const [saveStatus, setSaveStatus] = useState("");
  const [intent, setIntent] = useState("save");
  const [reviewed, setReviewed] = useState<ActionState | null>(null);
  const [retryId, setRetryId] = useState<string | undefined>(undefined);
  const [resetKey, setResetKey] = useState(0);
  const [restored, setRestored] = useState(false);
  const [scanning, startScan] = useTransition();

  const creationKeyRef = useRef<string | undefined>(undefined);
  const fieldRevisions = useRef<Record<string, number>>({});
  const scanRequest = useRef(0);
  const voiceGeneration = useRef(0);
  const completedScanFileRef = useRef<File | null>(null);
  const inFlightScanFileRef = useRef<File | null>(null);
  const baseOccurredOnRef = useRef(values.occurredOn);
  const retryIdRef = useRef<string | undefined>(undefined);
  const lastStateRef = useRef<ActionState>(state);
  /** O que este formulário fez com o rascunho: só apaga o que ele mesmo gravou, e não grava mais depois de salvar. */
  const draftStatus = useRef<"empty" | "stored" | "closed">("empty");

  // readReceipt is hoisted below; the hook always invokes its latest callback after shrinking photos.
  const photos = useReceiptPhotos(() => readReceipt(false));

  function clearFeedbackForNextEdit() {
    if (saveStatus) setSaveStatus("");
    if (aiNotice) setAiNotice("");
  }

  function patchFields(patch: Partial<ExpenseFieldsState> | ((prev: ExpenseFieldsState) => ExpenseFieldsState), clearHintFor?: string) {
    clearFeedbackForNextEdit();
    const next = typeof patch === "function" ? patch(fieldsRef.current) : { ...fieldsRef.current, ...patch };
    fieldsRef.current = next;
    setFields(next);
    if (clearHintFor) {
      setAiFilled((prev) => (prev.includes(clearHintFor) ? prev.filter((item) => item !== clearHintFor) : prev));
    }
  }

  const optionsDetails = useStickyOpen(
    Boolean(fields.counterparty || fields.notes || state.fieldErrors?.counterparty || state.fieldErrors?.notes),
    resetKey,
  );

  const expenseId = values.id ?? retryId;
  const editing = Boolean(expenseId);
  // Retry of a saved purchase: amount and payment stay as saved (installments go along so the server refuses to rewrite installment 1).
  const retrying = editing && !values.id;
  const labor = categories.find((category) => category.id === fields.categoryId)?.kind === "labor";
  const duplicate = state.duplicate && reviewed !== state ? state.duplicate : undefined;
  const hasCategories = categories.length > 0;
  const itemsSumCents = itemsMode === "products" ? sumDraftRowsCents(itemRows) : 0;

  // On a slow connection the person types before hydration, and in Safari React does not replay those events:
  // the next render would write the empty state over what was typed. Adopt the DOM values first.
  // A stored draft comes back here too, under whatever was already typed, so the blank form never flashes.
  useLayoutEffect(() => {
    if (editing || !formRef.current) return;
    const typed = new FormData(formRef.current);
    const read = (name: string) => String(typed.get(name) ?? "");
    const patch: Partial<ExpenseFieldsState> = {};
    for (const name of ["amount", "description", "occurredOn"] as const) {
      if (read(name) && read(name) !== fieldsRef.current[name]) patch[name] = read(name);
    }
    const paid = read("paid");
    if (paid && paid !== (fieldsRef.current.partial ? "p" : fieldsRef.current.paid ? "1" : "0")) Object.assign(patch, { paid: paid === "1", partial: paid === "p" });
    const typedCategoryId = read("categoryId");
    const categoryTyped = typedCategoryId && typedCategoryId !== fieldsRef.current.categoryId;
    const draft = draftKey ? readExpenseDraft(draftKey) : null;
    if (draft) restoreDraft(draft);
    if (Object.keys(patch).length) {
      bump(...Object.keys(patch));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the DOM is the source here, once, before the first paint
      patchFields(patch);
    }
    if (categoryTyped) handleCategoryChange(typedCategoryId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  // Focus Valor on open only with a mouse: on a phone the keyboard would cover the photo and voice shortcuts.
  useEffect(() => {
    if (!editing && window.matchMedia("(pointer: fine)").matches) amountRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  useEffect(() => {
    if (!draftKey || editing || draftStatus.current === "closed") return;
    const draft = { fields, itemRows, itemsMode, modeLocked, customDescription };
    if (hasDraftContent(draft)) {
      writeExpenseDraft(draftKey, draft);
      draftStatus.current = "stored";
    } else if (draftStatus.current === "stored") {
      removeExpenseDraft(draftKey);
      draftStatus.current = "empty";
    }
  }, [customDescription, draftKey, editing, fields, itemRows, itemsMode, modeLocked]);

  // Consolidated post-submit handling: navigation, next-expense reset, duplicate scroll and error focus.
  useEffect(() => {
    if (lastStateRef.current === state) return;
    lastStateRef.current = state;

    const nextRetryId = retryExpenseId(retryIdRef.current, state);
    retryIdRef.current = nextRetryId;
    setRetryId(nextRetryId);

    if (state.success) {
      triggerHaptic("success");
      if (!state.again) {
        closeDraft();
        showNotice({ message: values.id ? "Alterações salvas." : `Despesa salva: ${formatBRL(brlToCents(fieldsRef.current.amount))}.` });
        router.push(listHref);
        return;
      }
    }

    if (state.again || state.queued) {
      setSaveStatus(state.again ? "Despesa salva." : QUEUED_MESSAGE);
      resetForm(fieldsRef.current);
      if (state.again || window.matchMedia("(pointer: fine)").matches) amountRef.current?.focus();
      return;
    }

    if (state.duplicate && reviewed !== state) {
      duplicateRef.current?.scrollIntoView({ block: "center" });
      return;
    }

    if (state.error && !state.duplicate) {
      const form = formRef.current;
      // The person may have closed the products section; the error inside it has to be visible.
      if (state.fieldErrors?.items) form?.querySelector("[data-expense-items-editor]")?.closest("details")?.setAttribute("open", "");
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
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- photos.clear is stable in behavior; only react to action state transitions
  }, [state, canMarkPaid, listHref, router]);

  /** Volta ao formulário em branco, mantendo só a data e a categoria pedidas. */
  function resetForm({ occurredOn, categoryId }: Pick<ExpenseFieldsState, "occurredOn" | "categoryId">) {
    baseOccurredOnRef.current = occurredOn;
    patchFields({
      amount: "",
      occurredOn,
      description: "",
      counterparty: "",
      notes: "",
      categoryId,
      paid: canMarkPaid,
      partial: false,
      dueOn: canMarkPaid ? "" : occurredOn,
      installments: "1",
    });
    const blankRows = [createEmptyItemRow()];
    itemRowsRef.current = blankRows;
    setItemRows(blankRows);
    setItemsMode(categories.find((c) => c.id === categoryId)?.kind === "labor" ? "simple" : "products");
    setModeLocked(false);
    setDetailRequested(false);
    setCustomDescription(false);
    setTranscript("");
    setAiFilled([]);
    setAiNotice("");
    setScanError("");
    setNfeText("");
    setNfeNotice("");
    setRestored(false);
    photos.clear();
    creationKeyRef.current = undefined;
    fieldRevisions.current = {};
    completedScanFileRef.current = null;
    inFlightScanFileRef.current = null;
    scanRequest.current += 1;
    voiceGeneration.current += 1;
    setResetKey((key) => key + 1);
    if (fileRef.current) fileRef.current.value = "";
  }

  function restoreDraft(draft: ExpenseFormDraft) {
    // The work may have changed since: a deleted category or product, or a role that no longer marks as paid.
    const categoryId = categories.some((c) => c.id === draft.fields.categoryId) ? draft.fields.categoryId : initialCategoryId;
    patchFields({ ...draft.fields, categoryId, paid: draft.fields.paid && canMarkPaid });
    const rows = draft.itemRows.map((row, index) => ({
      ...row,
      // new keys: the editor numbers the rows it adds from zero again
      localKey: `item-draft-${index}`,
      productId: products.some((p) => p.id === row.productId) ? row.productId : undefined,
    }));
    itemRowsRef.current = rows;
    setItemRows(rows);
    setItemsMode(draft.itemsMode);
    setModeLocked(draft.modeLocked);
    setCustomDescription(draft.customDescription);
    setRestored(true);
  }

  function closeDraft() {
    draftStatus.current = "closed";
    if (draftKey) removeExpenseDraft(draftKey);
  }

  function handleItemsChange(nextRows: ExpenseItemDraftRow[]) {
    const prevSumCents = sumDraftRowsCents(itemRowsRef.current);
    itemRowsRef.current = nextRows;
    setItemRows(nextRows);
    const nextSumCents = sumDraftRowsCents(nextRows);
    const nextSummary = summarizeDraftRows(nextRows);
    const currentAmountText = fieldsRef.current.amount.trim();
    const currentAmountCents = brlToCents(fieldsRef.current.amount);
    const canSyncAmount = !retrying && (!currentAmountText || currentAmountCents === prevSumCents);
    const patch: Partial<ExpenseFieldsState> = {};
    if (canSyncAmount && nextSumCents > 0) {
      patch.amount = centsToInput(nextSumCents);
    } else if (canSyncAmount && prevSumCents > 0 && nextSumCents === 0) {
      patch.amount = "";
    }
    if (!customDescription && nextSummary) {
      patch.description = nextSummary;
    }
    if (Object.keys(patch).length) patchFields(patch);
  }

  function handleModeChange(nextMode: "products" | "simple") {
    setModeLocked(true);
    setItemsMode(nextMode);
    setDetailRequested(nextMode === "products");
    // The editor moves in or out of the disclosure and remounts: give the focus back to the mode button.
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[data-expense-items-editor] button[aria-pressed]")?.focus());
    if (nextMode === "products") {
      const sum = sumDraftRowsCents(itemRowsRef.current);
      const summary = summarizeDraftRows(itemRowsRef.current);
      const patch: Partial<ExpenseFieldsState> = {};
      if (!retrying && sum > 0 && !fieldsRef.current.amount.trim()) patch.amount = centsToInput(sum);
      if (!customDescription && summary && !fieldsRef.current.description.trim()) patch.description = summary;
      if (Object.keys(patch).length) patchFields(patch);
    }
  }

  function handleCategoryChange(nextCategoryId: string) {
    patchFields({ categoryId: nextCategoryId }, "categoryId");
    if (!modeLocked && !isChildInstallment) {
      const hasTypedItem = itemRowsRef.current.some((r) => r.productName.trim() || r.total.trim());
      if (!hasTypedItem) {
        const nextKind = categories.find((c) => c.id === nextCategoryId)?.kind;
        setItemsMode(nextKind === "labor" ? "simple" : "products");
      }
    }
  }

  function prefillItemFromAi(summary: string | null, totalCents: number | null) {
    if (itemsMode !== "products" || isChildInstallment) return;
    const rows = itemRowsRef.current;
    if (rows.length !== 1) return;
    const first = rows[0];
    if (first.productName.trim() || first.unitPrice.trim() || first.total.trim()) return;
    const productName = summary?.trim() ?? "";
    const total = totalCents && totalCents > 0 ? centsToInput(totalCents) : "";
    if (!productName && !total) return;
    const match = productName ? products.find((p) => normalizeProductName(p.name) === normalizeProductName(productName)) : undefined;
    const updated: ExpenseItemDraftRow = {
      ...first,
      productId: match?.id,
      productName: match?.name ?? productName.slice(0, 120),
      unit: match?.defaultUnit ?? first.unit,
      quantity: "1",
      unitPrice: total,
      total,
      lastEdited: "total",
    };
    itemRowsRef.current = [updated];
    setItemRows([updated]);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter, false);
  }

  // `confirmDuplicate` = "Salvar mesmo assim": não é botão submit, então o Enter nunca o aciona.
  function send(form: HTMLFormElement, submitter: HTMLElement | null, confirmDuplicate: boolean, dropPhotos = false) {
    if (!hasCategories) return;
    if (!dropPhotos && photos.preparingPhotos) {
      setScanError("Aguarde a preparação das fotos antes de salvar.");
      document.getElementById("scan-error")?.scrollIntoView({ block: "center" });
      return;
    }
    if (!dropPhotos && photos.photoError) {
      document.getElementById("photo-error")?.scrollIntoView({ block: "center" });
      form.querySelector<HTMLElement>('[aria-label="Remover fotos selecionadas"]')?.focus();
      return;
    }
    // FormData built here (not via `action`) so React does not reset the form: the photos survive an error.
    const body = new FormData(form, submitter);
    if (dropPhotos) body.delete("receipt");
    if (!expenseId || creationKeyRef.current) body.set("creationKey", creationKeyRef.current ??= crypto.randomUUID());
    // Safari < 16.4 / Chrome < 112 ignore the submitter argument.
    if (submitter instanceof HTMLButtonElement && submitter.name) body.set(submitter.name, submitter.value);
    if (confirmDuplicate) body.set("confirmDuplicate", "1");
    // "Salvar mesmo assim" ou "Guardar sem foto agora" preservam o intent do envio anterior ("save" ou "another").
    if (body.get("confirmDuplicate") === "1" || dropPhotos) body.set("intent", intent);
    else setIntent(body.get("intent") === "another" ? "another" : "save");
    startTransition(() => save(body));
  }

  // Every programmatic write bumps the fields it touches, so a pending voice or receipt result skips them.
  function bump(...fieldNames: string[]) {
    for (const field of fieldNames) fieldRevisions.current[field] = (fieldRevisions.current[field] ?? 0) + 1;
  }

  function applyOccurredOn(nextDate: string, fromUser = true) {
    const prev = fieldsRef.current;
    const syncDueOn = !canMarkPaid && !editing && (!prev.dueOn || prev.dueOn === prev.occurredOn);
    if (syncDueOn) bump("dueOn");
    patchFields(
      { occurredOn: nextDate, ...(syncDueOn ? { dueOn: nextDate } : {}) },
      fromUser ? "occurredOn" : undefined,
    );
  }

  function handlePick(event: ChangeEvent<HTMLInputElement>) {
    scanRequest.current += 1;
    completedScanFileRef.current = null;
    inFlightScanFileRef.current = null;
    setScanError("");
    clearFeedbackForNextEdit();
    void photos.onPick(event);
  }

  function handleCameraCapture(captured: File[]) {
    // Appending a 2nd camera photo keeps any in-flight scan of photo 1 alive in slow 3G.
    setScanError("");
    clearFeedbackForNextEdit();
    void photos.appendFiles(captured, fileRef.current);
  }

  function removeAllPhotos() {
    scanRequest.current += 1;
    completedScanFileRef.current = null;
    inFlightScanFileRef.current = null;
    setScanError("");
    clearFeedbackForNextEdit();
    photos.clear();
    if (fileRef.current) fileRef.current.value = "";
  }

  function removePhotoAt(index: number) {
    if (index === 0) {
      scanRequest.current += 1;
      completedScanFileRef.current = null;
      inFlightScanFileRef.current = null;
    }
    setScanError("");
    photos.removeAt(index, fileRef.current);
  }

  function readReceipt(force = false) {
    const selected = Array.from(fileRef.current?.files ?? []);
    if (!selected.length || photosError(selected)) return;
    const file = selected[0];
    if (!force && (completedScanFileRef.current === file || inFlightScanFileRef.current === file)) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setScanError("Sem sinal para ler a nota agora. Preencha os campos à mão ou remova a foto para guardar sem sinal.");
      return;
    }
    inFlightScanFileRef.current = file;

    const request = ++scanRequest.current;
    const revisions = { ...fieldRevisions.current };
    const unchanged = (field: string) => revisions[field] === fieldRevisions.current[field];
    setScanError("");
    setAiNotice("");
    const body = new FormData();
    body.set("file", file);
    startScan(async () => {
      try {
        const result = await scanReceiptAction(body).catch((error: unknown) => ({ ok: false as const, error: offlineMessageOrThrow(error) }));
        if (request !== scanRequest.current) return;
        if (!result.ok) {
          setScanError(result.error);
          return;
        }
        completedScanFileRef.current = file;
        const filled: string[] = [];
        const current = fieldsRef.current;
        const { totalCents, issueDate, description: summary, counterpartyName } = result.data;
        const patch: Partial<ExpenseFieldsState> = {};
        if (unchanged("amount") && totalCents > 0 && !current.amount.trim()) {
          patch.amount = centsToInput(totalCents);
          filled.push("amount");
        }
        if (unchanged("occurredOn") && issueDate && current.occurredOn === baseOccurredOnRef.current) {
          applyOccurredOn(issueDate, false);
          filled.push("occurredOn");
        }
        if (unchanged("description") && summary && !current.description.trim()) {
          patch.description = summary;
          filled.push("description");
        }
        if (unchanged("counterparty") && counterpartyName && !current.counterparty.trim()) {
          patch.counterparty = counterpartyName;
          filled.push("counterparty");
        }
        if (Object.keys(patch).length) patchFields(patch);
        prefillItemFromAi(
          unchanged("description") ? summary : null,
          unchanged("amount") ? totalCents : null,
        );
        bump(...filled);
        if (filled.length) {
          triggerHaptic("light");
          setAiFilled((prev) => Array.from(new Set([...prev, ...filled])));
        } else {
          setAiNotice("A leitura terminou sem campos novos para preencher. Confira ou preencha à mão.");
        }
      } finally {
        if (inFlightScanFileRef.current === file) inFlightScanFileRef.current = null;
      }
    });
  }

  function prepareVoiceResult() {
    const revisions = { ...fieldRevisions.current };
    const request = voiceGeneration.current;
    const unchanged = (field: string) => revisions[field] === fieldRevisions.current[field];
    return (data: VoiceExpenseData) => {
      if (request !== voiceGeneration.current) return;
      const filled: string[] = [];
      const current = fieldsRef.current;
      const patch: Partial<ExpenseFieldsState> = {};
      setTranscript(data.transcript);
      setAiNotice("");
      if (unchanged("amount") && data.amountCents && !current.amount.trim()) {
        patch.amount = centsToInput(data.amountCents);
        filled.push("amount");
      }
      if (unchanged("occurredOn") && data.occurredOn && current.occurredOn === baseOccurredOnRef.current) {
        applyOccurredOn(data.occurredOn, false);
        filled.push("occurredOn");
      }
      if (unchanged("description") && data.description && !current.description.trim()) {
        patch.description = data.description;
        filled.push("description");
      }
      if (unchanged("counterparty") && data.counterparty && !current.counterparty.trim()) {
        patch.counterparty = data.counterparty;
        filled.push("counterparty");
      }
      if (unchanged("categoryId") && data.categoryId) {
        patch.categoryId = data.categoryId;
        filled.push("categoryId");
      }
      if (Object.keys(patch).length) patchFields(patch);
      const voiceCategoryId = patch.categoryId ?? current.categoryId;
      const voiceCategoryKind = categories.find((c) => c.id === voiceCategoryId)?.kind;
      const hasTypedItem = itemRowsRef.current.some((r) => r.productName.trim() || r.total.trim());
      if (voiceCategoryKind === "labor" && !modeLocked && !isChildInstallment && !hasTypedItem) {
        setItemsMode("simple");
      } else {
        prefillItemFromAi(
          unchanged("description") ? data.description : null,
          unchanged("amount") ? data.amountCents : null,
        );
      }
      bump(...filled);
      if (filled.length) {
        triggerHaptic("light");
        setAiFilled((prev) => Array.from(new Set([...prev, ...filled])));
      }
    };
  }

  function fillFromNfeKey(nfe: NfeKey) {
    setNfeText(nfe.key);
    bump("notes");
    patchFields((prev) => ({ ...prev, notes: notesWithNfeKey(prev.notes, nfe.key) }));
    const currentOccurredOn = fieldsRef.current.occurredOn;
    if (!values.id && currentOccurredOn === baseOccurredOnRef.current) {
      const nextDate = dateForNfeMonth(currentOccurredOn, nfe.issueMonth);
      bump("occurredOn");
      applyOccurredOn(nextDate, false);
    }
    setNfeNotice(NFE_VALUE_NOTICE);
  }

  const hint = (field: string) => (aiFilled.includes(field) ? <p className="text-xs text-[var(--muted)]">Preenchido automaticamente. Confira.</p> : null);
  const inlineError = (field: string) =>
    state.error && !duplicate && state.fieldErrors?.[field] ? (
      <FieldError id={`expense-error-${field}`}>{state.fieldErrors[field]}</FieldError>
    ) : null;
  const itemsError = state.error && !duplicate ? state.fieldErrors?.items : undefined;
  const itemsFilled = itemRows.some((r) => r.productName.trim() || r.unitPrice.trim() || r.total.trim());
  // Collapsed by default in "products" mode; it stays mounted, so the data sent is the same open or closed.
  const itemsEditor = (
    <ExpenseItemsEditor
      editing={editing}
      itemsError={itemsError}
      mode={itemsMode}
      onChange={handleItemsChange}
      onModeChange={handleModeChange}
      onSuggestCategory={(suggestedCategoryId) => {
        if (!fieldRevisions.current.categoryId) {
          patchFields({ categoryId: suggestedCategoryId });
        }
      }}
      products={products}
      readonly={retrying}
      rows={itemRows}
    />
  );

  const errorCoveredInline = Boolean(state.error && Object.values(state.fieldErrors ?? {}).includes(state.error));

  const showDescriptionInput = true;
  void showDescriptionInput;

  return (
    <Card className="expense-form-card grid gap-3">
      <form
        className="relative grid"
        onChange={(event) => {
          const target = event.nativeEvent.target;
          if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement)) return;
          if (!target.name) return;
          clearFeedbackForNextEdit();
          fieldRevisions.current[target.name] = (fieldRevisions.current[target.name] ?? 0) + 1;
        }}
        onSubmit={submit}
        ref={formRef}
      >
        <input name="workId" type="hidden" value={workId} />
        {expenseId ? <input name="id" type="hidden" value={expenseId} /> : null}

        <p
          className="rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] px-3 py-2 text-sm font-semibold text-[var(--text)] empty:sr-only"
          role="status"
        >
          {saveStatus}
        </p>

        {restored ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] py-1 pl-3 pr-1 text-sm text-[var(--text)]">
            <p role="status">Rascunho recuperado, sem fotos.</p>
            <Button
              className="shrink-0"
              onClick={() => {
                resetForm({ occurredOn: values.occurredOn, categoryId: initialCategoryId });
                amountRef.current?.focus();
              }}
              type="button"
              variant="quiet"
            >
              Descartar
            </Button>
          </div>
        ) : null}

        <div
          className={
            aiFilled.length > 0 || aiNotice
              ? "flex items-center gap-1.5 rounded-xl border border-[var(--action)] bg-[var(--surface-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)]"
              : "sr-only"
          }
          role="status"
        >
          {aiFilled.length > 0 ? (
            <>
              <Sparkles aria-hidden="true" className="shrink-0" size={14} />
              <span>{aiFilled.length} {aiFilled.length === 1 ? "campo preenchido" : "campos preenchidos"} pela nota ou áudio. Confira antes de salvar.</span>
            </>
          ) : aiNotice ? (
            <span>{aiNotice}</span>
          ) : null}
        </div>

        <ReceiptQuickActions
          fileRef={fileRef}
          onPick={handlePick}
          onRemoveAll={removeAllPhotos}
          onRemoveAt={removePhotoAt}
          photos={photos}
          prepareVoiceResult={prepareVoiceResult}
          resetKey={resetKey}
          scanError={scanError}
          scanning={scanning}
          transcript={transcript}
          workId={workId}
        />

        {retrying ? (
          <div className="grid gap-1.5 rounded-xl border border-[var(--input-border)] bg-[var(--surface-soft)] px-3 py-2 text-xs text-[var(--text)]" role="note">
            <p className="font-semibold">
              Esta despesa já foi salva. Valor e pagamento ficam bloqueados enquanto você reenvia a foto ou ajusta outros campos.
            </p>
            {Number(fields.installments) > 1 ? (
              <Link className="inline-flex min-h-11 items-center font-semibold text-[var(--accent)] underline justify-self-start" href={`/obras/${workId}/despesas/${expenseId}`}>
                Abrir parcela 1 para anexar a foto
              </Link>
            ) : null}
          </div>
        ) : null}

        <div className="expense-primary-row grid grid-cols-1 min-[360px]:grid-cols-[1fr_1.15fr] lg:grid-cols-2 gap-3 max-lg:gap-2">
          <div className="grid gap-1.5 min-w-0 content-start">
            <FieldLabel htmlFor="amount">Valor (R$)</FieldLabel>
            <div className="expense-amount">
              <span aria-hidden="true">R$</span>
              <Input
                enterKeyHint="next"
                id="amount"
                inputMode="decimal"
                {...fieldErrorProps(state, "amountCents", "expense-error")}
                name="amount"
                onBlur={() => {
                  // "2" -> "2,00"; text the server parser rejects stays as typed so the error still shows.
                  const cents = brlToCents(fields.amount);
                  if (!retrying && Number.isFinite(cents) && cents > 0) patchFields({ amount: centsToInput(cents) });
                }}
                onChange={(e) => patchFields({ amount: e.target.value }, "amount")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !retrying && !fields.description.trim()) {
                    e.preventDefault();
                    document.getElementById("description")?.focus();
                  }
                }}
                placeholder="0,00"
                readOnly={retrying}
                ref={amountRef}
                required
                value={fields.amount}
              />
            </div>
            {itemsSumCents > 0 ? (
              brlToCents(fields.amount) === itemsSumCents ? (
                <p className="text-xs text-[var(--muted)] tabular-nums">Atualizado pela soma dos produtos.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--muted)] tabular-nums">
                  <span>Soma dos produtos: {formatBRL(itemsSumCents)}</span>
                  {!retrying ? (
                    <button
                      className="inline-flex min-h-11 items-center font-semibold text-[var(--accent)] hover:underline"
                      onClick={() => {
                        bump("amount");
                        patchFields({ amount: centsToInput(itemsSumCents) }, "amount");
                      }}
                      type="button"
                    >
                      Usar soma
                    </button>
                  ) : null}
                </div>
              )
            ) : null}
            {inlineError("amountCents")}
            {hint("amount")}
          </div>

          <div className="grid gap-1.5 min-w-0 content-start">
            <FieldLabel htmlFor="occurredOn">Data</FieldLabel>
            <Input
              id="occurredOn"
              {...fieldErrorProps(state, "occurredOn", "expense-error")}
              name="occurredOn"
              onChange={(e) => applyOccurredOn(e.target.value)}
              required
              type="date"
              value={fields.occurredOn}
            />
            {inlineError("occurredOn")}
            {hint("occurredOn")}
          </div>
        </div>

        <div className="grid gap-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <FieldLabel htmlFor="description">Descrição</FieldLabel>
            {itemsMode === "products" && customDescription && itemRows.some((r) => r.productName.trim()) ? (
              <button
                className="inline-flex min-h-11 items-center text-xs font-semibold text-[var(--accent)] hover:underline"
                onClick={() => {
                  setCustomDescription(false);
                  const auto = summarizeDraftRows(itemRows);
                  if (auto) patchFields({ description: auto });
                }}
                type="button"
              >
                Usar resumo dos produtos
              </button>
            ) : null}
          </div>
          <Input
            autoCapitalize="sentences"
            autoCorrect="on"
            enterKeyHint="next"
            id="description"
            maxLength={200}
            {...fieldErrorProps(state, "description", "expense-error")}
            name="description"
            onChange={(e) => {
              setCustomDescription(Boolean(e.target.value.trim()));
              patchFields({ description: e.target.value }, "description");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                formRef.current?.querySelector<HTMLElement>('[name="categoryId"]:checked, [name="categoryId"]')?.focus();
              }
            }}
            placeholder="Ex.: cimento, diária do pedreiro"
            required
            value={fields.description}
          />
          {inlineError("description")}
          {hint("description")}
        </div>

        <div className="grid gap-1.5 min-w-0">
          <CategoryPicker
            categories={categories}
            onChange={handleCategoryChange}
            state={state}
            value={fields.categoryId}
          />
          {inlineError("categoryId")}
          {hint("categoryId")}
        </div>
        {labor ? (
          <LaborCalculator
            key={resetKey}
            onUse={(value) => {
              bump("amount");
              patchFields({ amount: value }, "amount");
            }}
          />
        ) : null}

        {isChildInstallment ? (
          <p className="rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] px-3 py-2 text-xs text-[var(--muted)]">
            Os produtos desta compra ficam vinculados à parcela 1.
          </p>
        ) : itemsUnavailable ? (
          <LoadError>Não foi possível carregar os produtos desta despesa. Eles não serão alterados ao salvar.</LoadError>
        ) : itemsMode === "products" ? (
          <Disclosure key={resetKey} open={detailRequested || itemsFilled || Boolean(itemsError)} title="Detalhar produtos (opcional)" variant="inline">
            {itemsEditor}
          </Disclosure>
        ) : itemsEditor}

        {retrying ? (
          <>
            <input name="paid" type="hidden" value={fields.partial ? "p" : fields.paid ? "1" : "0"} />
            {!fields.paid || fields.partial ? <input name="dueOn" type="hidden" value={fields.dueOn} /> : null}
            {!fields.paid && Number(fields.installments) > 1 ? <input name="installments" type="hidden" value={fields.installments} /> : null}
          </>
        ) : (
          <>
            <PaymentFields
              amount={fields.amount}
              canMarkPaid={canMarkPaid}
              dueOn={fields.dueOn}
              editing={editing}
              hideErrors={Boolean(duplicate)}
              installmentLabel={values.installmentNumber && values.installmentCount ? `Parcela ${values.installmentNumber} de ${values.installmentCount}.` : undefined}
              installments={fields.installments}
              onDueOnChange={(dueOn) => patchFields({ dueOn })}
              onInstallmentsChange={(installments) => patchFields({ installments })}
              onPaidChange={(paid) => patchFields({ paid })}
              onPartialChange={(partial) => patchFields({ partial })}
              paid={fields.paid}
              partial={fields.partial}
              state={state}
              wasPaid={editing && (values.paid ?? false) && !(values.partial ?? false)}
            />
          </>
        )}

        <div className="expense-more">
          <ReceiptOptions
            canDelete={canDelete}
            fileRef={fileRef}
            nfe={{
              text: nfeText,
              notice: nfeNotice,
              onKey: fillFromNfeKey,
              onChange: (value) => {
                setNfeText(value);
                setNfeNotice("");
              },
            }}
            onCameraCapture={handleCameraCapture}
            onRead={() => readReceipt(true)}
            open={receipts.length > 0 || Boolean(photos.photoError || scanError || retryId)}
            photos={photos}
            receipts={receipts}
            resetKey={resetKey}
            scanning={scanning}
            workId={workId}
          />

          <details className="expense-options" onToggle={optionsDetails.onToggle} open={optionsDetails.open}>
            <summary><Store aria-hidden="true" size={18} />Fornecedor e observação</summary>
            <div className="grid gap-3 pt-2">
              <div className="grid gap-1.5 min-w-0">
                <FieldLabel htmlFor="counterparty">Fornecedor ou profissional</FieldLabel>
                <Input
                  autoCapitalize="words"
                  id="counterparty"
                  list="counterparty-options"
                  maxLength={150}
                  {...fieldErrorProps(state, "counterparty", "expense-error")}
                  name="counterparty"
                  onChange={(e) => patchFields({ counterparty: e.target.value }, "counterparty")}
                  value={fields.counterparty}
                />
                <datalist id="counterparty-options">
                  {counterparties.map((name) => <option key={name} value={name} />)}
                </datalist>
                {recentCounterparties.length > 0 ? (
                  <div aria-label="Sugestões de fornecedores recentes" className="flex flex-wrap gap-1.5 pt-1" role="group">
                    {recentCounterparties.map((name) => (
                      <button
                        className="inline-flex min-h-11 min-w-11 items-center justify-center px-3 py-1.5 rounded-full border border-[var(--input-border)] bg-[var(--surface-soft)] text-xs font-medium text-[var(--text)] hover:border-[var(--action)] transition-colors"
                        key={name}
                        onClick={() => {
                          bump("counterparty");
                          patchFields({ counterparty: name }, "counterparty");
                        }}
                        type="button"
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                ) : null}
                {inlineError("counterparty")}
                {hint("counterparty")}
              </div>

              <div className="grid gap-1.5 min-w-0">
                <FieldLabel htmlFor="notes">Observação</FieldLabel>
                <textarea
                  autoCapitalize="sentences"
                  className="ui-input"
                  id="notes"
                  maxLength={500}
                  {...fieldErrorProps(state, "notes", "expense-error")}
                  name="notes"
                  onChange={(e) => patchFields({ notes: e.target.value })}
                  rows={2}
                  value={fields.notes}
                />
                {inlineError("notes")}
              </div>
            </div>
          </details>
        </div>

        {duplicate ? (
          <div ref={duplicateRef}>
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
          </div>
        ) : state.error ? (
          <div className="grid gap-2">
            {errorCoveredInline ? (
              <p className="sr-only" id="expense-error">{state.error}</p>
            ) : (
              <FieldError id="expense-error">{state.error}</FieldError>
            )}
            {state.error === PHOTOS_OFFLINE_MESSAGE && !editing && photos.fileNames.length > 0 ? (
              <Button
                className="w-full sm:w-auto justify-self-start"
                disabled={saving}
                onClick={() => {
                  const form = formRef.current;
                  removeAllPhotos();
                  if (form) send(form, null, false, true);
                }}
                type="button"
                variant="secondary"
              >
                Guardar sem foto agora
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* On phones this bar sticks to the bottom (globals.css), one row tall so it never covers much of the form.
            With enlarged text the two buttons stack instead of breaking words. */}
        {duplicate ? null : (
          <div className={`expense-actions gap-2 ${editing ? "grid" : "flex flex-wrap"} sm:flex sm:flex-nowrap sm:items-center`}>
            <Button
              className={`w-full sm:w-auto ${editing ? "" : "flex-[1.15_1_7.5rem] sm:flex-none"}`}
              disabled={saving || photos.preparingPhotos || !hasCategories}
              type="submit"
              variant={paymentIsPrimary ? "secondary" : "primary"}
            >
              {saving ? "Salvando…" : photos.preparingPhotos ? "Preparando fotos…" : "Salvar despesa"}
            </Button>
            {!editing ? (
              <Button
                className="w-full flex-[1_1_7.5rem] sm:w-auto sm:flex-none expense-save-another"
                disabled={saving || photos.preparingPhotos || !hasCategories}
                name="intent"
                type="submit"
                value="another"
                variant="secondary"
              >
                Salvar e lançar outra
              </Button>
            ) : null}
            <Button
              className="w-full sm:w-auto sm:ml-auto expense-cancel"
              onClick={() => {
                closeDraft();
                router.push(listHref);
              }}
              type="button"
              variant="quiet"
            >
              Cancelar
            </Button>
          </div>
        )}
      </form>

      {values.id && canDelete ? <DeleteExpenseForm expenseId={values.id} workId={workId} /> : null}
    </Card>
  );
}
