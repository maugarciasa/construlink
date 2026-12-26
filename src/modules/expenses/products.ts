export const COMMON_PRODUCT_UNITS = [
  "un",
  "sc",
  "m²",
  "m³",
  "m",
  "kg",
  "L",
  "cx",
  "barra",
  "rolo",
  "milheiro",
  "diária",
  "vb",
] as const;

export interface ProductCatalogEntry {
  id: string;
  name: string;
  defaultUnit: string;
  defaultCategoryId: string | null;
  lastUnitPriceCents?: number | null;
}

export interface ExpenseItemInput {
  productId?: string;
  productName: string;
  quantity: number;
  unit: string;
  unitPriceCents: number;
  totalCents: number;
}

export interface ExpenseItemDraftRow {
  localKey: string;
  productId?: string;
  productName: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  total: string;
  /** Último modo editado pelo usuário para recalcular sem brigar com quem digita. */
  lastEdited?: "unitPrice" | "total";
}

export interface ExpenseItemSummary {
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
  unitPriceCents: number;
  totalCents: number;
}

export interface ProductUnitBreakdown {
  unit: string;
  qty: number;
  totalCents: number;
}

export interface ProductSummaryRow {
  productId: string;
  name: string;
  defaultUnit: string;
  defaultCategoryId: string | null;
  purchaseCount: number;
  totalCents: number;
  minUnitPriceCents: number | null;
  maxUnitPriceCents: number | null;
  lastUnitPriceCents: number | null;
  lastPurchasedOn: string | null;
  categoryIds: string[];
  units: ProductUnitBreakdown[];
}

export interface WorkProductSummary {
  products: ProductSummaryRow[];
  totalProductsCents: number;
  unitemizedCount: number;
  unitemizedCents: number;
}

/** Espelha `app_private.normalize_product_name` do Postgres para evitar duplicidades por grafia. */
export function normalizeProductName(name: string): string {
  const trimmed = name.trim().toLowerCase();
  if (!trimmed) return "";
  const ascii = trimmed
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return ascii || trimmed;
}

/** Busca produtos existentes no catálogo por correspondência exata, prefixo ou tokens em comum. */
export function findMatchingProducts(
  query: string,
  catalog: readonly ProductCatalogEntry[],
  limit = 6,
): { exact: ProductCatalogEntry | null; suggestions: ProductCatalogEntry[] } {
  const norm = normalizeProductName(query);
  if (!norm) return { exact: null, suggestions: catalog.slice(0, limit) };

  const exact = catalog.find((p) => normalizeProductName(p.name) === norm) ?? null;
  const queryTokens = norm.split(" ").filter(Boolean);

  const scored: { entry: ProductCatalogEntry; score: number }[] = [];
  for (const entry of catalog) {
    const entryNorm = normalizeProductName(entry.name);
    if (entryNorm === norm) {
      scored.push({ entry, score: 100 });
      continue;
    }
    if (entryNorm.startsWith(norm)) {
      scored.push({ entry, score: 80 });
      continue;
    }
    if (entryNorm.includes(norm) || norm.includes(entryNorm)) {
      scored.push({ entry, score: 60 });
      continue;
    }
    const entryTokens = entryNorm.split(" ").filter(Boolean);
    const hits = queryTokens.filter((qt) => entryTokens.some((et) => et.startsWith(qt) || qt.startsWith(et))).length;
    if (hits > 0) {
      const ratio = hits / Math.max(queryTokens.length, entryTokens.length);
      if (ratio >= 0.4) scored.push({ entry, score: Math.round(ratio * 50) });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name, "pt-BR"));
  return { exact, suggestions: scored.slice(0, limit).map((s) => s.entry) };
}

/** Converte quantidade digitada em pt-BR ("1,5", "1.250,25", "1.000" = mil ou "1.5") para número. */
export function parseQuantityInput(text: string): number {
  const clean = text.trim();
  if (!clean) return Number.NaN;
  // Se houver vírgula, assume formato pt-BR (ponto = milhar, vírgula = decimal).
  if (clean.includes(",")) {
    if (!/^\d{1,3}(?:\.\d{3})*(?:,\d{1,3})?$|^\d+(?:,\d{1,3})?$/.test(clean)) return Number.NaN;
    return Number(clean.replaceAll(".", "").replace(",", "."));
  }
  // Sem vírgula, ponto em grupos de três é milhar, como em parseBRL.
  if (/^[1-9]\d{0,2}(?:\.\d{3})+$/.test(clean)) return Number(clean.replaceAll(".", ""));
  if (!/^\d+(?:\.\d{1,3})?$/.test(clean)) return Number.NaN;
  return Number(clean);
}

/** Formata quantidade numérica em pt-BR sem zeros supérfluos à direita. */
export function formatQuantityBR(qty: number): string {
  if (!Number.isFinite(qty)) return "";
  return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 3 }).format(qty);
}

/** Formata quantidade para input editável ("1.5" -> "1,5"). */
export function quantityToInput(qty: number): string {
  if (!Number.isFinite(qty) || qty <= 0) return "";
  const fixed = Number(qty.toFixed(3));
  return String(fixed).replace(".", ",");
}

export function computeItemTotalCents(quantity: number, unitPriceCents: number): number | null {
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isSafeInteger(unitPriceCents) || unitPriceCents < 0) return null;
  const total = Math.round(quantity * unitPriceCents);
  return Number.isSafeInteger(total) && total > 0 ? total : null;
}

export function computeUnitPriceCents(quantity: number, totalCents: number): number | null {
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isSafeInteger(totalCents) || totalCents <= 0) return null;
  const unit = Math.round(totalCents / quantity);
  return Number.isSafeInteger(unit) && unit >= 0 ? unit : null;
}

/** Corta texto por code point (nunca parte um emoji no meio). */
function truncateCodePoints(text: string, max: number): string {
  let out = "";
  for (const ch of text) {
    if (out.length + ch.length > max) break;
    out += ch;
  }
  return out;
}

/** Gera resumo limpo para `expenses.description` a partir dos produtos lançados (máx 200 chars). */
export function summarizeItemsDescription(
  items: readonly { productName: string; quantity: number; unit: string }[],
): string {
  const valid = items.filter((item) => item.productName.trim().length > 0);
  if (valid.length === 0) return "";
  if (valid.length === 1) {
    const item = valid[0];
    const qtyLabel = Number.isFinite(item.quantity) && item.quantity > 0 ? ` (${formatQuantityBR(item.quantity)} ${item.unit.trim() || "un"})` : "";
    const head = truncateCodePoints(item.productName.trim(), Math.max(1, 200 - qtyLabel.length));
    return `${head}${qtyLabel}`.slice(0, 200);
  }
  if (valid.length === 2) {
    const joined = `${valid[0].productName.trim()}, ${valid[1].productName.trim()}`;
    if (joined.length <= 200) return joined;
  }
  const first = valid[0].productName.trim();
  const suffix = ` + ${valid.length - 1} ${valid.length - 1 === 1 ? "item" : "itens"}`;
  return `${truncateCodePoints(first, Math.max(1, 200 - suffix.length))}${suffix}`;
}
