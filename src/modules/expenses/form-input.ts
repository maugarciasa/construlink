import { brlToCents, formText } from "@/lib/form";

/** paid: "1" ou vazio = já paguei; "0" = vou pagar depois; "p" = vou pagar aos poucos (parcial, não paga ainda). */
export function expenseFormToInput(formData: FormData): Record<string, unknown> {
  const mode = formText(formData, "paid");
  return {
    id: formText(formData, "id") || undefined,
    creationKey: formText(formData, "creationKey") || undefined,
    workId: formText(formData, "workId"),
    categoryId: formText(formData, "categoryId"),
    occurredOn: formText(formData, "occurredOn"),
    amountCents: brlToCents(formText(formData, "amount")),
    description: formText(formData, "description"),
    counterparty: formText(formData, "counterparty"),
    notes: formText(formData, "notes"),
    paid: mode !== "0" && mode !== "p",
    partial: mode === "p",
    dueOn: formText(formData, "dueOn") || undefined,
    installments: formText(formData, "installments") ? Number(formText(formData, "installments")) : 1,
  };
}

/** O lançador não marca despesa como paga (o banco recusa): vira "a pagar", vencendo na data da compra se ele não escolheu. */
export function asLauncherInput(input: Record<string, unknown>): Record<string, unknown> {
  const dueOn = input.dueOn || (input.partial ? undefined : input.occurredOn) || undefined;
  return { ...input, paid: false, dueOn };
}

export function paymentFormToInput(formData: FormData): Record<string, unknown> {
  return {
    workId: formText(formData, "workId"),
    expenseId: formText(formData, "expenseId"),
    requestKey: formText(formData, "requestKey"),
    amountCents: brlToCents(formText(formData, "amount")),
    paidOn: formText(formData, "paidOn"),
    method: formText(formData, "method") || undefined,
    description: formText(formData, "description"),
    notes: formText(formData, "notes"),
    correctsId: formText(formData, "correctsId") || undefined,
  };
}
