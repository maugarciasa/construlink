import { formatBRL } from "@/lib/format";
import { splitInstallments } from "@/lib/money";
import type { ActionState } from "@/modules/shared/result";
import { brlToCents } from "./form-input";

/** Limite do corpo da requisição (next.config: serverActions.bodySizeLimit), com folga para os outros campos. */
export const MAX_REQUEST_PHOTO_BYTES = 15 * 1024 * 1024;

/** "3 × R$ 400,00"; com resto, "1 × R$ 3,34 + 2 × R$ 3,33". `null` se o valor ou as parcelas não servem. */
export function installmentSummary(amount: string, count: number): string | null {
  const cents = brlToCents(amount);
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  let parts: bigint[];
  try {
    parts = splitInstallments(BigInt(cents), count);
  } catch {
    return null;
  }
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (first === last) return `${count} × ${formatBRL(Number(first))}`;
  const bigger = parts.filter((part) => part === first).length;
  return `${bigger} × ${formatBRL(Number(first))} + ${count - bigger} × ${formatBRL(Number(last))}`;
}

/** Dias × valor da diária, em centavos; `null` se algum dos dois for inválido. */
export function laborTotalCents(days: string, daily: string): number | null {
  const count = Number(days);
  const cents = brlToCents(daily);
  if (!Number.isInteger(count) || count <= 0 || !Number.isSafeInteger(cents) || cents <= 0) return null;
  const total = count * cents;
  return Number.isSafeInteger(total) ? total : null;
}

/** Id of the expense the form is resubmitting: sticks after "saved but photo failed" and any later error; cleared on a new expense. */
export function retryExpenseId(current: string | undefined, state: ActionState): string | undefined {
  if (state.again || state.queued) return undefined;
  return state.id ?? current;
}
