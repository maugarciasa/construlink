import { brlToCents, formText } from "@/lib/form";
import { computeItemTotalCents, computeUnitPriceCents, parseQuantityInput, summarizeItemsDescription } from "./products";

interface RawFormItem {
  productId?: string;
  productName?: string;
  quantity?: string;
  unit?: string;
  unitPrice?: string;
  total?: string;
}

function parseFormItems(formData: FormData): {
  productId?: string;
  productName: string;
  quantity: number;
  unit: string;
  unitPriceCents: number;
  totalCents: number;
}[] | undefined {
  if (!formData.has("itemsJson")) return undefined;
  const rawJson = formText(formData, "itemsJson");
  if (!rawJson.trim()) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return undefined;
  const rows = parsed as RawFormItem[];
  const nonEmpty = rows.filter((row) => {
    const name = typeof row.productName === "string" ? row.productName.trim() : "";
    const qty = typeof row.quantity === "string" ? row.quantity.trim() : "";
    const unitPrice = typeof row.unitPrice === "string" ? row.unitPrice.trim() : "";
    const total = typeof row.total === "string" ? row.total.trim() : "";
    return Boolean(name || qty || unitPrice || total);
  });
  if (nonEmpty.length === 0) return [];

  return nonEmpty.map((row) => {
    const productName = typeof row.productName === "string" ? row.productName.trim() : "";
    const unit = typeof row.unit === "string" && row.unit.trim() ? row.unit.trim() : "un";
    const quantity = typeof row.quantity === "string" ? parseQuantityInput(row.quantity) : Number.NaN;
    const rawTotal = typeof row.total === "string" && row.total.trim() ? brlToCents(row.total) : Number.NaN;
    const rawUnitPrice = typeof row.unitPrice === "string" && row.unitPrice.trim() ? brlToCents(row.unitPrice) : Number.NaN;

    let totalCents = rawTotal;
    let unitPriceCents = rawUnitPrice;

    if (!Number.isSafeInteger(totalCents) && Number.isFinite(quantity) && quantity > 0 && Number.isSafeInteger(unitPriceCents) && unitPriceCents >= 0) {
      totalCents = computeItemTotalCents(quantity, unitPriceCents) ?? Number.NaN;
    }
    if (!Number.isSafeInteger(unitPriceCents) && Number.isFinite(quantity) && quantity > 0 && Number.isSafeInteger(totalCents) && totalCents > 0) {
      unitPriceCents = computeUnitPriceCents(quantity, totalCents) ?? Number.NaN;
    }

    return {
      ...(typeof row.productId === "string" && row.productId.trim() ? { productId: row.productId.trim() } : {}),
      productName,
      quantity,
      unit,
      unitPriceCents,
      totalCents,
    };
  });
}

/** paid: "1" ou vazio = já paguei; "0" = vou pagar depois; "p" = vou pagar aos poucos (parcial, não paga ainda). */
export function expenseFormToInput(formData: FormData): Record<string, unknown> {
  const mode = formText(formData, "paid");
  const items = parseFormItems(formData);

  let amountCents = brlToCents(formText(formData, "amount"));
  if (!Number.isFinite(amountCents) && !formText(formData, "amount").trim() && items && items.length > 0) {
    const sum = items.reduce<number>((acc, item) => (Number.isSafeInteger(item.totalCents) && item.totalCents > 0 ? acc + item.totalCents : Number.NaN), 0);
    if (Number.isSafeInteger(sum) && sum > 0) amountCents = sum;
  }

  let description = formText(formData, "description");
  if (!description.trim() && items && items.length > 0) {
    description = summarizeItemsDescription(items);
  }

  return {
    id: formText(formData, "id") || undefined,
    creationKey: formText(formData, "creationKey") || undefined,
    workId: formText(formData, "workId"),
    categoryId: formText(formData, "categoryId"),
    occurredOn: formText(formData, "occurredOn"),
    amountCents,
    description,
    counterparty: formText(formData, "counterparty"),
    notes: formText(formData, "notes"),
    paid: mode !== "0" && mode !== "p",
    partial: mode === "p",
    dueOn: formText(formData, "dueOn") || undefined,
    installments: formText(formData, "installments") ? Number(formText(formData, "installments")) : 1,
    ...(items ? { items } : {}),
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
