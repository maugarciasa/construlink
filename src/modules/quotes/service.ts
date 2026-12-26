import { validationFailure } from "@/modules/shared/field-errors";
import { z } from "zod";
import { dateISO, todayISO } from "@/lib/format";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { rankOffers } from "./compare";
import { launchInputSchema, offerInputSchema, quoteInputSchema } from "./schema";
import { joinInstallments, summarizePriceHistory, type ExpensePriceRow, type ItemPriceSummary, type PriceRecord } from "./price-history";

export interface QuoteOffer {
  id: string;
  supplier: string;
  totalCents: number;
  deliveryDays: number | null;
  note: string | null;
  chosen: boolean;
  /** 1 = mais barata (empate: menor prazo). */
  rank: number;
  /** Quanto custa a mais que a mais barata. */
  diffCents: number;
}

export interface QuoteView {
  id: string;
  item: string;
  quantity: number;
  unit: string;
  status: "open" | "decided";
  /** Despesa lançada a partir da proposta escolhida (null se ainda não lançada ou se foi excluída). */
  expenseId: string | null;
  /** Ordenadas por rankOffers. */
  offers: QuoteOffer[];
}

const quantityFormatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
export const quantityText = (quantity: number) => quantityFormatter.format(quantity);

export async function listQuotes(db: Db, workId: string): Promise<ServiceResult<QuoteView[]>> {
  const [quotes, offers] = await Promise.all([
    db.from("work_quotes").select("id, item, quantity, unit, status, expense_id").eq("work_id", workId).order("created_at", { ascending: false }),
    db
      .from("work_quote_offers")
      .select("id, quote_id, supplier, total_cents, delivery_days, note, chosen")
      .eq("work_id", workId)
      .order("created_at"),
  ]);
  if (quotes.error || offers.error) return fail(GENERIC_ERROR);
  const offersByQuote = new Map<string, typeof offers.data>();
  for (const offer of offers.data) {
    const quoteId = offer.quote_id;
    const group = offersByQuote.get(quoteId);
    if (group) group.push(offer);
    else offersByQuote.set(quoteId, [offer]);
  }
  return {
    ok: true,
    data: quotes.data.map((q) => {
      const own = offersByQuote.get(q.id) ?? [];
      const byId = new Map(own.map((o) => [o.id, o]));
      const ranked = rankOffers(own.map((o) => ({ id: o.id, totalCents: o.total_cents, deliveryDays: o.delivery_days })));
      return {
        id: q.id,
        item: q.item,
        quantity: q.quantity,
        unit: q.unit,
        status: q.status === "decided" ? "decided" : "open",
        expenseId: q.expense_id,
        offers: ranked.map(({ id, rank, diffCents }) => {
          const o = byId.get(id)!;
          return { id, supplier: o.supplier, totalCents: o.total_cents, deliveryDays: o.delivery_days, note: o.note, chosen: o.chosen, rank, diffCents };
        }),
      };
    }),
  };
}

export async function createQuote(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = quoteInputSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const { workId, item, quantity, unit } = parsed.data;
  const res = await db.from("work_quotes").insert({ owner_id: ownerId, work_id: workId, item, quantity, unit }).select("id").single();
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: { id: res.data.id } };
}

export async function addOffer(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = offerInputSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const { workId, quoteId, supplier, totalCents, deliveryDays, note } = parsed.data;
  const res = await db
    .from("work_quote_offers")
    .insert({ owner_id: ownerId, work_id: workId, quote_id: quoteId, supplier, total_cents: totalCents, delivery_days: deliveryDays, note })
    .select("id")
    .single();
  if (res.error?.code === "23505") return fail("Este fornecedor já tem proposta nesta cotação.");
  if (res.error?.code === "23503") return fail("Cotação não encontrada.");
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: { id: res.data.id } };
}

export async function chooseOffer(db: Db, offerId: string): Promise<ServiceResult> {
  if (!z.uuid().safeParse(offerId).success) return fail("Proposta não encontrada.");
  const res = await db.rpc("choose_quote_offer", { p_offer_id: offerId });
  // P0002: a proposta não existe ou quem chama não pode alterar a cotação (RLS)
  if (res.error?.code === "P0002") return fail("Proposta não encontrada.");
  if (res.error?.code === "P0001") return fail("Esta cotação já foi lançada como despesa.");
  return res.error ? fail(GENERIC_ERROR) : { ok: true, data: undefined };
}

const LAUNCHED_WITHOUT_EXPENSE = "Esta proposta já foi lançada, mas a despesa dela foi excluída.";

/** Escolha, criação e vínculo usam o mesmo lock/transação no banco. */
export async function launchChosenOffer(db: Db, _ownerId: string, input: unknown): Promise<ServiceResult<{ expenseId: string }>> {
  const parsed = launchInputSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const { workId, quoteId, categoryId, dueOn } = parsed.data;
  const res = await db.rpc("launch_quote_offer", {
    p_work_id: workId, p_quote_id: quoteId, p_category_id: categoryId,
    p_occurred_on: todayISO(), p_due_on: dueOn,
  });
  const errors: Record<string, string> = {
    P0002: "Cotação não encontrada.", P0004: "Escolha uma proposta antes de lançar.",
    P0005: "Escolha a categoria", P0003: LAUNCHED_WITHOUT_EXPENSE,
  };
  if (res.error) return fail(errors[res.error.code] ?? GENERIC_ERROR);
  return res.data ? { ok: true, data: { expenseId: res.data } } : fail(GENERIC_ERROR);
}

/** Apaga a cotação e as propostas (cascade). A despesa já lançada continua. */
export async function deleteQuote(db: Db, workId: string, quoteId: string): Promise<ServiceResult> {
  const res = await db.from("work_quotes").delete().eq("id", quoteId).eq("work_id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}


function ilikeTerm(q: string) {
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return `"${pattern.replace(/[\\"]/g, "\\$&")}"`;
}

function extractSearchNeedles(queries: string[]): string[] {
  const needles = new Set<string>();
  for (const q of queries) {
    const tokens = q.trim().split(/\s+/).filter((t) => t.length >= 2);
    for (const token of tokens) {
      needles.add(token);
      if (needles.size >= 8) return [...needles];
    }
  }
  return [...needles];
}

const EXPENSE_PRICE_COLUMNS = "id, description, counterparty, amount_cents, occurred_on, paid, installment_group, installment_number";
const EXPENSE_PRICE_LIMIT = 200;

function buildPriceRecords(
  expensesData: ExpensePriceRow[] | null,
  quotesData: Array<{ id: string; item: string; quantity: number; unit: string }> | null,
  offersData: Array<{ id: string; quote_id: string; supplier: string; total_cents: number; created_at: string }> | null,
): PriceRecord[] {
  const records: PriceRecord[] = [];
  if (expensesData) {
    for (const exp of joinInstallments(expensesData, EXPENSE_PRICE_LIMIT)) {
      records.push({
        id: exp.id,
        itemDescription: exp.description,
        counterparty: exp.counterparty ?? "(sem fornecedor)",
        amountCents: exp.amount_cents,
        occurredOn: exp.occurred_on,
        source: "expense",
        paid: exp.paid,
      });
    }
  }
  if (quotesData && offersData) {
    const quotesMap = new Map(quotesData.map((q) => [q.id, q]));
    for (const off of offersData) {
      const q = quotesMap.get(off.quote_id);
      if (!q) continue;
      records.push({
        id: off.id,
        itemDescription: q.item,
        counterparty: off.supplier,
        amountCents: off.total_cents,
        quantity: q.quantity,
        unit: q.unit,
        unitPriceCents: q.quantity > 0 ? Math.round(off.total_cents / q.quantity) : null,
        occurredOn: dateISO(new Date(off.created_at)),
        source: "quote",
      });
    }
  }
  return records;
}

export async function loadWorkPriceRecords(db: Db, workId: string): Promise<PriceRecord[]> {
  const [expensesRes, quotesRes, offersRes] = await Promise.all([
    db
      .from("expenses")
      .select(EXPENSE_PRICE_COLUMNS)
      .eq("work_id", workId)
      .order("occurred_on", { ascending: false })
      .order("installment_group")
      .limit(EXPENSE_PRICE_LIMIT),
    db
      .from("work_quotes")
      .select("id, item, quantity, unit")
      .eq("work_id", workId),
    db
      .from("work_quote_offers")
      .select("id, quote_id, supplier, total_cents, created_at, chosen")
      .eq("work_id", workId),
  ]);
  return buildPriceRecords(expensesRes.data, quotesRes.data, offersRes.data);
}

/** Carrega registros relevantes para comparar as cotações listadas sem ler a tabela expenses inteira. `null` = a leitura falhou. */
export async function loadQuoteComparisonRecords(db: Db, workId: string, quotes: QuoteView[]): Promise<PriceRecord[] | null> {
  const quoteRecords: PriceRecord[] = [];
  for (const q of quotes) {
    for (const off of q.offers) {
      quoteRecords.push({
        id: off.id,
        itemDescription: q.item,
        counterparty: off.supplier,
        amountCents: off.totalCents,
        quantity: q.quantity,
        unit: q.unit,
        unitPriceCents: q.quantity > 0 ? Math.round(off.totalCents / q.quantity) : null,
        occurredOn: todayISO(),
        source: "quote",
      });
    }
  }
  if (quotes.length === 0) return quoteRecords;
  const needles = extractSearchNeedles(quotes.map((q) => q.item));
  let expQuery = db
    .from("expenses")
    .select(EXPENSE_PRICE_COLUMNS)
    .eq("work_id", workId)
    .order("occurred_on", { ascending: false })
    .order("installment_group")
    .limit(EXPENSE_PRICE_LIMIT);
  if (needles.length > 0) {
    expQuery = expQuery.or(needles.map((n) => `description.ilike.${ilikeTerm(n)}`).join(","));
  }
  const expensesRes = await expQuery;
  if (expensesRes.error) return null;
  return [...buildPriceRecords(expensesRes.data, null, null), ...quoteRecords];
}

/** Busca sob demanda o histórico de preços filtrado no Postgres (evita enviar todas as despesas no SSR). `null` = a leitura falhou. */
export async function searchWorkPriceSummary(db: Db, workId: string, itemQuery: string): Promise<ItemPriceSummary | null> {
  const trimmed = itemQuery.trim();
  if (trimmed.length < 2) return summarizePriceHistory(trimmed, []);
  const needles = extractSearchNeedles([trimmed]);
  let expQuery = db
    .from("expenses")
    .select(EXPENSE_PRICE_COLUMNS)
    .eq("work_id", workId)
    .order("occurred_on", { ascending: false })
    .order("installment_group")
    .limit(EXPENSE_PRICE_LIMIT);
  if (needles.length > 0) {
    expQuery = expQuery.or(needles.map((n) => `description.ilike.${ilikeTerm(n)}`).join(","));
  }
  let quotesQuery = db.from("work_quotes").select("id, item, quantity, unit").eq("work_id", workId);
  if (needles.length > 0) {
    quotesQuery = quotesQuery.or(needles.map((n) => `item.ilike.${ilikeTerm(n)}`).join(","));
  }
  const [expensesRes, quotesRes] = await Promise.all([expQuery, quotesQuery]);
  if (expensesRes.error || quotesRes.error) return null;
  const quoteIds = quotesRes.data.map((q) => q.id);
  const offersRes = quoteIds.length > 0
    ? await db.from("work_quote_offers").select("id, quote_id, supplier, total_cents, created_at").in("quote_id", quoteIds)
    : { data: [], error: null };
  if (offersRes.error) return null;
  const records = buildPriceRecords(expensesRes.data, quotesRes.data, offersRes.data);
  return summarizePriceHistory(trimmed, records);
}

export async function loadItemPriceHistory(db: Db, workId: string, itemQuery: string): Promise<ItemPriceSummary> {
  const records = await loadWorkPriceRecords(db, workId);
  return summarizePriceHistory(itemQuery, records);
}
