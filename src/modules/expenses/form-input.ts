import { brlToCents, formText } from "@/lib/form";

export function expenseFormToInput(formData: FormData): Record<string, unknown> {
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
    paid: formText(formData, "paid") !== "0",
    dueOn: formText(formData, "dueOn") || undefined,
    installments: formText(formData, "installments") ? Number(formText(formData, "installments")) : 1,
  };
}
