import type { Db } from "@/modules/shared/result";

export const GALLERY_PAGE_SIZE = 30;
const SIGNED_URL_SECONDS = 300;

export interface GalleryItem {
  id: string;
  url: string;
  mimeType: string;
  expenseId: string;
  description: string;
  counterparty: string | null;
  occurredOn: string;
  amountCents: number;
}

export interface GalleryFilters {
  q?: string;
  /** YYYY-MM */
  month?: string;
  page?: number;
}

function monthRange(month: string) {
  const [year, m] = month.split("-").map(Number);
  const next = m === 12 ? `${year + 1}-01-01` : `${year}-${String(m + 1).padStart(2, "0")}-01`;
  return { from: `${month}-01`, to: next };
}

/** Texto livre para o filtro `or` do PostgREST: `%`, `_` e `\` literais no ilike; aspas protegem vírgula e parênteses. */
function ilikeTerm(q: string) {
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return `"${pattern.replace(/[\\"]/g, "\\$&")}"`;
}

/** Notas de uma obra, mais recentes primeiro. URLs assinadas só para a página pedida. */
export async function listWorkReceipts(db: Db, workId: string, filters: GalleryFilters = {}) {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const q = filters.q?.trim().slice(0, 100);
  let query = db
    .from("receipts")
    .select("id, storage_path, mime_type, expenses!inner(id, work_id, description, counterparty, occurred_on, amount_cents)", { count: "exact" })
    .eq("expenses.work_id", workId);
  if (q) {
    const term = ilikeTerm(q);
    query = query.or(`description.ilike.${term},counterparty.ilike.${term}`, { referencedTable: "expenses" });
  }
  if (filters.month) {
    const range = monthRange(filters.month);
    query = query.gte("expenses.occurred_on", range.from).lt("expenses.occurred_on", range.to);
  }
  const from = (page - 1) * GALLERY_PAGE_SIZE;
  const res = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + GALLERY_PAGE_SIZE - 1);
  const rows = res.data ?? [];
  const total = res.count ?? 0;

  const signed = rows.length
    ? await db.storage.from("receipts").createSignedUrls(rows.map((row) => row.storage_path), SIGNED_URL_SECONDS)
    : { data: [] };
  const urlByPath = new Map((signed.data ?? []).map((entry) => [entry.path, entry.signedUrl]));

  const items: GalleryItem[] = rows.flatMap((row) => {
    const url = urlByPath.get(row.storage_path);
    if (!url) return [];
    const e = row.expenses;
    return [{
      id: row.id,
      url,
      mimeType: row.mime_type,
      expenseId: e.id,
      description: e.description,
      counterparty: e.counterparty,
      occurredOn: e.occurred_on,
      amountCents: e.amount_cents,
    }];
  });
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / GALLERY_PAGE_SIZE)) };
}
