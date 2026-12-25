"use client";

import { useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, GitMerge, Pencil, Search, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  FieldError,
  FieldLabel,
  Input,
  NumericText,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { formatBRL, formatDateBR } from "@/lib/format";
import type { ActionState } from "@/modules/shared/result";
import { deleteWorkProductAction, mergeWorkProductsAction, renameWorkProductAction } from "./actions";
import {
  COMMON_PRODUCT_UNITS,
  findMatchingProducts,
  formatQuantityBR,
  type ProductCatalogEntry,
  type ProductSummaryRow,
  type WorkProductSummary,
} from "./products";

type SortMode = "total" | "name" | "purchases";

function formatProductQuantities(row: ProductSummaryRow): string {
  if (row.units.length === 0) return `0 ${row.defaultUnit}`;
  return row.units.map((u) => `${formatQuantityBR(u.qty)} ${u.unit}`).join(" + ");
}

function unitPriceDisplay(row: ProductSummaryRow): { primary: string; range?: string } {
  if (row.units.length === 1 && row.units[0].qty > 0) {
    const avgCents = Math.round(row.units[0].totalCents / row.units[0].qty);
    const primary = `${formatBRL(avgCents)} / ${row.units[0].unit}`;
    if (
      row.minUnitPriceCents !== null &&
      row.maxUnitPriceCents !== null &&
      row.minUnitPriceCents !== row.maxUnitPriceCents
    ) {
      return { primary, range: `${formatBRL(row.minUnitPriceCents)} – ${formatBRL(row.maxUnitPriceCents)}` };
    }
    return { primary };
  }
  if (row.lastUnitPriceCents !== null) {
    return { primary: `Último: ${formatBRL(row.lastUnitPriceCents)}` };
  }
  return { primary: "—" };
}

function sortMergeCandidates(product: ProductSummaryRow, allProducts: readonly ProductSummaryRow[]): ProductSummaryRow[] {
  const candidates = allProducts.filter((p) => p.productId !== product.productId);
  if (candidates.length <= 1) return candidates;
  const catalogEntries: ProductCatalogEntry[] = candidates.map((p) => ({
    id: p.productId,
    name: p.name,
    defaultUnit: p.defaultUnit,
    defaultCategoryId: p.defaultCategoryId,
  }));
  const { suggestions } = findMatchingProducts(product.name, catalogEntries, candidates.length);
  const rank = new Map(suggestions.map((s, idx) => [s.id, idx]));
  return [...candidates].sort((a, b) => {
    const ra = rank.get(a.productId);
    const rb = rank.get(b.productId);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return a.name.localeCompare(b.name, "pt-BR");
  });
}

function StandardizeProductDialog({
  workId,
  product,
  allProducts,
  categories,
  onClose,
}: {
  workId: string;
  product: ProductSummaryRow;
  allProducts: readonly ProductSummaryRow[];
  categories: readonly { id: string; name: string }[];
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const sortedCandidates = useMemo(() => sortMergeCandidates(product, allProducts), [allProducts, product]);
  const [name, setName] = useState(product.name);
  const [defaultUnit, setDefaultUnit] = useState(product.defaultUnit);
  const [defaultCategoryId, setDefaultCategoryId] = useState(product.defaultCategoryId ?? "");
  const [targetId, setTargetId] = useState(() => sortedCandidates[0]?.productId ?? "");

  const [renameState, renameAction, renaming] = useActionState<ActionState, FormData>(renameWorkProductAction, {});
  const [mergeState, mergeAction, merging] = useActionState<ActionState, FormData>(mergeWorkProductsAction, {});
  const [deleteState, deleteAction, deleting] = useActionState<ActionState, FormData>(deleteWorkProductAction, {});

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    if (renameState.success || mergeState.success || deleteState.success) {
      dialogRef.current?.close();
    }
  }, [renameState.success, mergeState.success, deleteState.success]);

  const otherProducts = sortedCandidates;
  const busy = renaming || merging || deleting;
  const unitInCommon = (COMMON_PRODUCT_UNITS as readonly string[]).includes(defaultUnit);

  return (
    <dialog
      aria-labelledby={titleId}
      className="app-dialog"
      onClick={(e) => {
        if (e.target === dialogRef.current) dialogRef.current.close();
      }}
      onClose={onClose}
      ref={dialogRef}
    >
      <div className="grid gap-5 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--text)]" id={titleId}>Padronizar produto</h2>
            <p className="text-sm text-[var(--muted)]">
              Ajuste o nome ou unifique duplicidades; todas as compras vinculadas serão atualizadas.
            </p>
          </div>
          <Button onClick={() => dialogRef.current?.close()} type="button" variant="quiet">
            Fechar
          </Button>
        </div>

        <form action={renameAction} className="grid gap-3">
          <input name="workId" type="hidden" value={workId} />
          <input name="productId" type="hidden" value={product.productId} />
          <div className="grid gap-1">
            <FieldLabel htmlFor="std-product-name">Nome padrão do produto</FieldLabel>
            <Input
              id="std-product-name"
              maxLength={120}
              name="name"
              onChange={(e) => setName(e.target.value)}
              required
              value={name}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="grid gap-1">
              <FieldLabel htmlFor="std-product-unit">Unidade padrão</FieldLabel>
              <Input
                id="std-product-unit"
                list="std-unit-list"
                maxLength={20}
                name="defaultUnit"
                onChange={(e) => setDefaultUnit(e.target.value)}
                required
                value={defaultUnit}
              />
              <datalist id="std-unit-list">
                {COMMON_PRODUCT_UNITS.map((u) => <option key={u} value={u} />)}
                {!unitInCommon && defaultUnit ? <option value={defaultUnit} /> : null}
              </datalist>
            </div>
            <div className="grid gap-1">
              <FieldLabel htmlFor="std-product-category">Categoria padrão (opcional)</FieldLabel>
              <select
                className="ui-input"
                id="std-product-category"
                name="defaultCategoryId"
                onChange={(e) => setDefaultCategoryId(e.target.value)}
                value={defaultCategoryId}
              >
                <option value="">Sem categoria fixa</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          {renameState.error ? <FieldError id="std-rename-error">{renameState.error}</FieldError> : null}
          <div className="flex justify-end">
            <Button disabled={busy} type="submit" variant="primary">
              {renaming ? "Salvando…" : "Salvar padrão"}
            </Button>
          </div>
        </form>

        {otherProducts.length > 0 ? (
          <form action={mergeAction} className="grid gap-3 border-t border-[var(--line)] pt-4">
            <input name="workId" type="hidden" value={workId} />
            <input name="sourceId" type="hidden" value={product.productId} />
            <div className="grid gap-1">
              <FieldLabel htmlFor="merge-target-id">
                Unificar “{product.name}” com outro produto já cadastrado
              </FieldLabel>
              <select
                className="ui-input"
                id="merge-target-id"
                name="targetId"
                onChange={(e) => setTargetId(e.target.value)}
                required
                value={targetId}
              >
                {otherProducts.map((other) => (
                  <option key={other.productId} value={other.productId}>
                    {other.name} ({other.purchaseCount} {other.purchaseCount === 1 ? "compra" : "compras"})
                  </option>
                ))}
              </select>
              <p className="text-xs text-[var(--muted)]">
                Move todo o histórico de “{product.name}” para o produto selecionado e remove a duplicidade.
              </p>
            </div>
            {mergeState.error ? <FieldError id="std-merge-error">{mergeState.error}</FieldError> : null}
            <div className="flex justify-end">
              <Button disabled={busy} type="submit" variant="secondary">
                <GitMerge aria-hidden="true" size={16} />
                <span>{merging ? "Unificando…" : "Unificar produtos"}</span>
              </Button>
            </div>
          </form>
        ) : null}

        {product.purchaseCount === 0 ? (
          <form action={deleteAction} className="grid gap-2 border-t border-[var(--line)] pt-4">
            <input name="workId" type="hidden" value={workId} />
            <input name="productId" type="hidden" value={product.productId} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[var(--muted)]">Sem compras vinculadas.</span>
              <Button disabled={busy} type="submit" variant="danger-soft">
                <Trash2 aria-hidden="true" size={15} />
                <span>{deleting ? "Excluindo…" : "Excluir produto"}</span>
              </Button>
            </div>
            {deleteState.error ? <FieldError id="std-delete-error">{deleteState.error}</FieldError> : null}
          </form>
        ) : null}
      </div>
    </dialog>
  );
}

export function ProductConsolidation({
  workId,
  summary,
  categories,
  canManage,
  filterParams,
}: {
  workId: string;
  summary: WorkProductSummary;
  categories: readonly { id: string; name: string }[];
  canManage: boolean;
  filterParams: { month?: string; categoryId?: string; situation?: string };
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("total");
  const [editingProduct, setEditingProduct] = useState<ProductSummaryRow | null>(null);
  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? summary.products.filter((p) => p.name.toLowerCase().includes(q))
      : [...summary.products];

    list.sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name, "pt-BR");
      if (sort === "purchases") return b.purchaseCount - a.purchaseCount || b.totalCents - a.totalCents;
      return b.totalCents - a.totalCents || a.name.localeCompare(b.name, "pt-BR");
    });
    return list;
  }, [query, sort, summary.products]);

  const filteredTotalCents = useMemo(
    () => filtered.reduce((acc, item) => acc + item.totalCents, 0),
    [filtered],
  );

  function productExpensesHref(productId: string) {
    const params = new URLSearchParams();
    if (filterParams.month) params.set("mes", filterParams.month);
    if (filterParams.categoryId) params.set("categoria", filterParams.categoryId);
    if (filterParams.situation) params.set("situacao", filterParams.situation);
    params.set("produto", productId);
    return `/obras/${workId}/despesas?${params.toString()}`;
  }

  if (summary.products.length === 0) {
    return (
      <EmptyState
        action={
          canManage ? (
            <Link className="ui-button ui-button-primary" href={`/obras/${workId}/despesas/nova`}>
              Lançar despesa
            </Link>
          ) : undefined
        }
        description="Ao lançar uma despesa, detalhe os produtos, quantidades e valores unitários para consultar o gasto consolidado por material."
        title="Nenhum produto detalhado ainda"
      />
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
            size={16}
          />
          <Input
            aria-label="Buscar produto"
            className="pl-9!"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar produto…"
            type="search"
            value={query}
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-[var(--muted)] shrink-0" htmlFor="sort-products">
            Ordenar
          </label>
          <select
            className="ui-input sm:w-44"
            id="sort-products"
            onChange={(e) => setSort(e.target.value as SortMode)}
            value={sort}
          >
            <option value="total">Maior gasto</option>
            <option value="purchases">Mais compras</option>
            <option value="name">Nome (A–Z)</option>
          </select>
        </div>
      </div>

      {query.trim() && filtered.length > 0 ? (
        <p className="text-xs sm:text-sm text-[var(--muted)] tabular-nums">
          <strong className="text-[var(--text)]">{filtered.length}</strong>{" "}
          {filtered.length === 1 ? "produto encontrado" : "produtos encontrados"} · Subtotal:{" "}
          <strong className="text-[var(--text)]"><NumericText>{formatBRL(filteredTotalCents)}</NumericText></strong>
        </p>
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState
          action={
            <Button onClick={() => setQuery("")} type="button" variant="secondary">
              Limpar busca
            </Button>
          }
          description={`Nenhum produto encontrado para “${query}”.`}
          title="Nenhum resultado"
        />
      ) : (
        <Table caption="Gastos consolidados por produto" className="data-table-stack">
          <TableHead>
            <TableRow>
              <TableHeader>Produto</TableHeader>
              <TableHeader numeric>Quantidade</TableHeader>
              <TableHeader numeric>Valor unitário</TableHeader>
              <TableHeader numeric>Total gasto</TableHeader>
              {canManage ? <TableHeader>Ações</TableHeader> : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {filtered.map((p) => {
              const unitInfo = unitPriceDisplay(p);
              const sharePct =
                summary.totalProductsCents > 0 ? Math.round((p.totalCents / summary.totalProductsCents) * 100) : 0;
              const catNames = p.categoryIds
                .map((id) => categoryName.get(id))
                .filter((v): v is string => Boolean(v));
              const fallbackCategory = p.defaultCategoryId ? categoryName.get(p.defaultCategoryId) : undefined;
              const shownCats = catNames.length ? catNames : fallbackCategory ? [fallbackCategory] : [];

              return (
                <TableRow key={p.productId}>
                  <TableCell label="Produto" wide>
                    <div className="grid gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          className="inline-flex min-h-11 items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
                          href={productExpensesHref(p.productId)}
                        >
                          <span>{p.name}</span>
                          <ArrowRight aria-hidden="true" size={14} />
                        </Link>
                        {shownCats.slice(0, 2).map((cat) => (
                          <Badge key={cat} variant="neutral">{cat}</Badge>
                        ))}
                      </div>
                      <p className="text-xs text-[var(--muted)] tabular-nums">
                        {p.purchaseCount} {p.purchaseCount === 1 ? "compra" : "compras"}
                        {p.lastPurchasedOn ? ` · última em ${formatDateBR(p.lastPurchasedOn)}` : ""}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell label="Quantidade" numeric>
                    {formatProductQuantities(p)}
                  </TableCell>
                  <TableCell label="Valor unitário" numeric>
                    <div className="grid gap-0.5 justify-items-end max-lg:justify-items-start">
                      <span>{unitInfo.primary}</span>
                      {unitInfo.range ? (
                        <span className="text-xs font-normal text-[var(--muted)]">{unitInfo.range}</span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell label="Total gasto" numeric>
                    <div className="grid gap-0.5 justify-items-end max-lg:justify-items-start">
                      <span className="font-bold text-[var(--text)]">{formatBRL(p.totalCents)}</span>
                      {summary.totalProductsCents > 0 && p.totalCents > 0 ? (
                        <span className="text-xs font-normal text-[var(--muted)]">{sharePct}% dos produtos</span>
                      ) : null}
                    </div>
                  </TableCell>
                  {canManage ? (
                    <TableCell className="product-actions-cell max-lg:border-t max-lg:border-[var(--line)] max-lg:pt-2" label="Ações" wide>
                      <Button
                        aria-label={`Padronizar ${p.name}`}
                        className="max-lg:w-full"
                        onClick={() => setEditingProduct(p)}
                        type="button"
                        variant="secondary"
                      >
                        <Pencil aria-hidden="true" size={14} />
                        <span>Padronizar</span>
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      {summary.unitemizedCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-soft)] px-3.5 py-2.5 text-xs sm:text-sm text-[var(--muted)]">
          <span>
            Mais {summary.unitemizedCount}{" "}
            {summary.unitemizedCount === 1 ? "lançamento sem produtos detalhados" : "lançamentos sem produtos detalhados"} (
            <NumericText className="font-semibold text-[var(--text)]">{formatBRL(summary.unitemizedCents)}</NumericText>), como mão de obra ou registros anteriores.
          </span>
          <Link className="font-semibold text-[var(--accent)] hover:underline" href={`/obras/${workId}/despesas`}>
            Ver lançamentos
          </Link>
        </div>
      ) : null}

      {editingProduct ? (
        <StandardizeProductDialog
          allProducts={summary.products}
          categories={categories}
          key={editingProduct.productId}
          onClose={() => setEditingProduct(null)}
          product={editingProduct}
          workId={workId}
        />
      ) : null}
    </div>
  );
}
