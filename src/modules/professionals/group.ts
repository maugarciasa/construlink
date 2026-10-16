export type AgreementKind = "diaria" | "empreitada";

export interface LaborExpense {
  counterparty: string | null;
  amount_cents: number;
  paid: boolean;
  /** Já pago (pagamentos efetivos); a pagar é amount_cents - paid_cents. */
  paid_cents: number;
}

export interface AgreementRow {
  id: string;
  name: string;
  agreed_cents: number;
  kind: string;
}

export interface Professional {
  key: string;
  name: string;
  paidCents: number;
  dueCents: number;
  totalCents: number;
  agreement: { id: string; agreedCents: number; kind: string } | null;
  /** combinado - pago - a pagar; null quando não há combinado */
  balanceCents: number | null;
}

const NO_NAME_LABEL = "Sem nome informado";

export const cleanName = (value: string | null | undefined) => (value ?? "").trim().replace(/\s+/g, " ");
export const normalizeName = (value: string | null | undefined) => cleanName(value).toLocaleLowerCase("pt-BR");

export function groupProfessionals(expenses: LaborExpense[], agreements: AgreementRow[]): Professional[] {
  const groups = new Map<string, { paid: number; due: number; names: Map<string, number> }>();
  const group = (key: string) => {
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { paid: 0, due: 0, names: new Map() }));
    return g;
  };

  for (const e of expenses) {
    const name = cleanName(e.counterparty);
    const g = group(normalizeName(name));
    g.paid += e.paid_cents;
    g.due += e.amount_cents - e.paid_cents;
    if (name) g.names.set(name, (g.names.get(name) ?? 0) + 1);
  }

  const agreementByKey = new Map<string, AgreementRow>();
  for (const a of agreements) {
    const key = normalizeName(a.name);
    if (!agreementByKey.has(key)) agreementByKey.set(key, a);
    group(key);
  }

  const rows = [...groups].map(([key, g]): Professional => {
    const agreement = agreementByKey.get(key) ?? null;
    // Deterministic regardless of read order: most used, then the agreement's name, then pt-BR order (capitals first).
    const agreed = agreement ? cleanName(agreement.name) : "";
    let name = "";
    let best = 0;
    for (const [candidate, count] of g.names) {
      const tieWins = candidate === agreed || (name !== agreed && candidate.localeCompare(name, "pt-BR", { caseFirst: "upper" }) < 0);
      if (count > best || (count === best && tieWins)) {
        name = candidate;
        best = count;
      }
    }
    name ||= agreement ? cleanName(agreement.name) : NO_NAME_LABEL;
    const totalCents = g.paid + g.due;
    return {
      key,
      name,
      paidCents: g.paid,
      dueCents: g.due,
      totalCents,
      agreement: agreement ? { id: agreement.id, agreedCents: agreement.agreed_cents, kind: agreement.kind } : null,
      balanceCents: agreement ? agreement.agreed_cents - totalCents : null,
    };
  });

  return rows.sort((a, b) => Number(a.key === "") - Number(b.key === "") || a.name.localeCompare(b.name, "pt-BR"));
}
