import { parseBRL } from "@/lib/money";

export const formText = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

export function brlToCents(value: string): number {
  try {
    return Number(parseBRL(value));
  } catch {
    return Number.NaN;
  }
}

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
