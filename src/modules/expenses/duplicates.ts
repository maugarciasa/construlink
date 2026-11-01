import { addDaysISO } from "@/lib/dates";

export const DUPLICATE_WINDOW_DAYS = 3;

export interface DuplicateProbe {
  amountCents: number;
  occurredOn: string;
  counterparty?: string | null;
}

const fold = (v: string) =>
  v
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const COMPANY_SUFFIX = /\b(ltda|me|epp|eireli|sa|s a|comercio|com|e)\b/g;
const core = (v: string) => fold(v).replace(COMPANY_SUFFIX, " ").replace(/\s+/g, " ").trim();

/** Mesmo fornecedor: igual depois de tirar caixa/acento/sufixo societário, ou um contém o outro (mínimo 4 letras). */
function sameCounterparty(a: string, b: string): boolean {
  const x = core(a);
  const y = core(b);
  if (!x || !y) return false;
  return x === y || (x.length >= 4 && y.includes(x)) || (y.length >= 4 && x.includes(y));
}

/** Mesmo valor E (mesmo dia) ou (até 3 dias de distância com o mesmo fornecedor). */
export function isPossibleDuplicate(probe: DuplicateProbe, other: DuplicateProbe): boolean {
  if (probe.amountCents !== other.amountCents) return false;
  const a = probe.counterparty?.trim();
  const b = other.counterparty?.trim();
  if (a && b && !sameCounterparty(a, b)) return false;
  if (probe.occurredOn === other.occurredOn) return true;
  if (!a || !b) return false;
  const [early, late] = probe.occurredOn < other.occurredOn ? [probe.occurredOn, other.occurredOn] : [other.occurredOn, probe.occurredOn];
  return late <= addDaysISO(early, DUPLICATE_WINDOW_DAYS);
}
