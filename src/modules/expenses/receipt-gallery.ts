import { monthRange } from "@/lib/dates";
import type { Db } from "@/modules/shared/result";
import { thumbnailPath } from "./receipt-thumbnail";

export const GALLERY_PAGE_SIZE = 30;
const SIGNED_URL_SECONDS = 300;

export interface GalleryItem {
  id: string;
  /** The original, opened by the tile. */
  url: string;
  /** Small WebP for the tile; the original when the receipt has none (older uploads, unreadable images). */
  thumbUrl: string;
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

/** Texto livre para o filtro `or` do PostgREST: `%`, `_` e `\` literais no ilike; aspas protegem vírgula e parênteses. */
function ilikeTerm(q: string) {
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return `"${pattern.replace(/[\\"]/g, "\\$&")}"`;
}

/** Notas de uma obra, mais recentes primeiro. URLs assinadas só para a página pedida. */
export async function listWorkReceipts(db: Db, workId: string, filters: GalleryFilters = {}) {
  let page = Math.max(1, Math.floor(filters.page ?? 1));
  const q = filters.q?.trim().slice(0, 100);
  const filtered = (head: boolean) => {
    let query = db
      .from("receipts")
      .select("id, storage_path, mime_type, expenses!inner(id, work_id, description, counterparty, occurred_on, amount_cents)", { count: "exact", head })
      .eq("expenses.work_id", workId);
    if (q) {
      const term = ilikeTerm(q);
      query = query.or(`description.ilike.${term},counterparty.ilike.${term}`, { referencedTable: "expenses" });
    }
    if (filters.month) {
      const range = monthRange(filters.month);
      query = query.gte("expenses.occurred_on", range.from).lt("expenses.occurred_on", range.to);
    }
    return query;
  };
  const fetchPage = (target: number) => {
    const from = (target - 1) * GALLERY_PAGE_SIZE;
    return filtered(false)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + GALLERY_PAGE_SIZE - 1);
  };
  let res = await fetchPage(page);
  // Past the last page PostgREST answers 416 (PGRST103) or an empty page: cap to the last page, like the expenses list.
  if (page > 1 && (res.error?.code === "PGRST103" || (!res.error && !res.data?.length))) {
    const counted = await filtered(true);
    if (!counted.error) {
      page = Math.max(1, Math.ceil((counted.count ?? 0) / GALLERY_PAGE_SIZE));
      res = await fetchPage(page);
    }
  }
  const rows = res.data ?? [];
  const total = res.count ?? 0;

  // One request signs originals and thumbnails; a missing thumbnail comes back with an error entry and no URL.
  const paths = rows.flatMap((row) => (row.mime_type.startsWith("image/") ? [row.storage_path, thumbnailPath(row.storage_path)] : [row.storage_path]));
  const signed = paths.length
    ? await db.storage.from("receipts").createSignedUrls(paths, SIGNED_URL_SECONDS)
    : { data: [], error: null };
  const urlByPath = new Map((signed.data ?? []).flatMap((entry) => (entry.signedUrl && entry.path ? [[entry.path, entry.signedUrl] as const] : [])));

  const items: GalleryItem[] = rows.flatMap((row) => {
    const url = urlByPath.get(row.storage_path);
    if (!url) return [];
    const e = row.expenses;
    return [{
      id: row.id,
      url,
      thumbUrl: urlByPath.get(thumbnailPath(row.storage_path)) ?? url,
      mimeType: row.mime_type,
      expenseId: e.id,
      description: e.description,
      counterparty: e.counterparty,
      occurredOn: e.occurred_on,
      amountCents: e.amount_cents,
    }];
  });
  // failed reads must not look like an empty gallery
  const failed = Boolean(res.error || signed.error || items.length !== rows.length);
  return { items, total, page, pageCount: Math.max(1, Math.ceil(total / GALLERY_PAGE_SIZE)), failed };
}
