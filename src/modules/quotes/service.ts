import { validationFailure } from "@/modules/shared/field-errors";
import { z } from "zod";
import { todayISO } from "@/lib/format";
import { saveExpense } from "@/modules/expenses/service";
import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { rankOffers } from "./compare";
import { launchInputSchema, offerInputSchema, quoteInputSchema } from "./schema";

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

/** "Cimento (50 saco)": item até 150 letras, quantidade até 15 e unidade até 20 cabem nas 200 da descrição. */
const quoteDescription = (item: string, quantity: number, unit: string) => `${item} (${quantityText(quantity)} ${unit})`;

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

/** Lança a proposta escolhida como despesa a pagar. A chave de criação é o id da proposta: repetir devolve a mesma despesa. */
export async function launchChosenOffer(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ expenseId: string }>> {
  const parsed = launchInputSchema.safeParse(input);
  if (!parsed.success) return validationFailure(parsed.error);
  const { workId, quoteId, categoryId, dueOn } = parsed.data;
  const [quote, offer, category] = await Promise.all([
    db.from("work_quotes").select("item, quantity, unit, expense_id").eq("id", quoteId).eq("work_id", workId).maybeSingle(),
    db.from("work_quote_offers").select("id, supplier, total_cents").eq("quote_id", quoteId).eq("work_id", workId).eq("chosen", true).maybeSingle(),
    db.from("categories").select("id").eq("id", categoryId).eq("work_id", workId).maybeSingle(),
  ]);
  if (quote.error || offer.error || category.error) return fail(GENERIC_ERROR);
  if (!quote.data) return fail("Cotação não encontrada.");
  // clique duplo ou outra aba: já lançada não é erro
  if (quote.data.expense_id) return { ok: true, data: { expenseId: quote.data.expense_id } };
  if (!offer.data) return fail("Escolha uma proposta antes de lançar.");
  if (!category.data) return fail("Escolha a categoria");

  const offerId = offer.data.id;
  const saved = await saveExpense(db, ownerId, {
    workId,
    categoryId,
    occurredOn: todayISO(),
    amountCents: offer.data.total_cents,
    description: quoteDescription(quote.data.item, quote.data.quantity, quote.data.unit),
    counterparty: offer.data.supplier,
    paid: false,
    dueOn,
    creationKey: offerId,
  });
  let expenseId = saved.ok ? saved.data.id : null;
  if (!saved.ok) {
    // tentativa anterior (outro dia, outra categoria ou outro vencimento) criou a despesa e não chegou a marcar a cotação
    const earlier = await db.from("expense_creation_requests").select("expense_id").eq("creation_key", offerId).maybeSingle();
    if (earlier.data && !earlier.data.expense_id) return fail(LAUNCHED_WITHOUT_EXPENSE);
    expenseId = earlier.data?.expense_id ?? null;
    if (!expenseId) return saved;
  }

  const marked = await db.from("work_quotes").update({ expense_id: expenseId }).eq("id", quoteId).is("expense_id", null).select("id");
  if (marked.error) return fail(GENERIC_ERROR);
  if (marked.data.length === 0) {
    // a outra chamada marcou primeiro: vale a despesa que ficou gravada nela
    const current = await db.from("work_quotes").select("expense_id").eq("id", quoteId).maybeSingle();
    return current.data?.expense_id ? { ok: true, data: { expenseId: current.data.expense_id } } : fail(GENERIC_ERROR);
  }
  return { ok: true, data: { expenseId: expenseId as string } };
}

/** Apaga a cotação e as propostas (cascade). A despesa já lançada continua. */
export async function deleteQuote(db: Db, workId: string, quoteId: string): Promise<ServiceResult> {
  const res = await db.from("work_quotes").delete().eq("id", quoteId).eq("work_id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}