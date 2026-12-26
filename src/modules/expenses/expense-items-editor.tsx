"use client";

import { useMemo, useRef, useState } from "react";
import { Check, Package, Plus, Trash2 } from "lucide-react";
import { FieldError, FieldLabel, Input, NumericText } from "@/components/ui";
import { centsToInput, formatBRL } from "@/lib/format";
import { brlToCents } from "@/lib/form";
import {
  COMMON_PRODUCT_UNITS,
  computeItemTotalCents,
  computeUnitPriceCents,
  findMatchingProducts,
  normalizeProductName,
  parseQuantityInput,
  type ExpenseItemDraftRow,
  type ProductCatalogEntry,
} from "./products";

const COMMON_UNIT_SET = new Set<string>(COMMON_PRODUCT_UNITS);

export function createEmptyItemRow(localKey = "item-0"): ExpenseItemDraftRow {
  return {
    localKey,
    productName: "",
    quantity: "1",
    unit: "un",
    unitPrice: "",
    total: "",
    lastEdited: "unitPrice",
  };
}

function serializeDraftRows(rows: readonly ExpenseItemDraftRow[]): string {
  const payload = rows
    .filter((r) => r.productName.trim() || r.unitPrice.trim() || r.total.trim())
    .map((r) => ({
      ...(r.productId ? { productId: r.productId } : {}),
      productName: r.productName.trim(),
      quantity: r.quantity.trim(),
      unit: r.unit.trim() || "un",
      unitPrice: r.unitPrice.trim(),
      total: r.total.trim(),
    }));
  return JSON.stringify(payload);
}

function resolveRowMath(row: ExpenseItemDraftRow, changed: "quantity" | "unitPrice" | "total"): ExpenseItemDraftRow {
  const qty = parseQuantityInput(row.quantity);
  if (!Number.isFinite(qty) || qty <= 0) return row;

  if (changed === "unitPrice" || (changed === "quantity" && row.lastEdited !== "total")) {
    const unitCents = brlToCents(row.unitPrice);
    if (Number.isSafeInteger(unitCents) && unitCents >= 0) {
      const totalCents = computeItemTotalCents(qty, unitCents);
      return {
        ...row,
        lastEdited: changed === "unitPrice" ? "unitPrice" : row.lastEdited,
        total: totalCents ? centsToInput(totalCents) : "",
      };
    }
    return { ...row, lastEdited: changed === "unitPrice" ? "unitPrice" : row.lastEdited };
  }

  const totalCents = brlToCents(row.total);
  if (Number.isSafeInteger(totalCents) && totalCents > 0) {
    const unitCents = computeUnitPriceCents(qty, totalCents);
    return {
      ...row,
      lastEdited: changed === "total" ? "total" : row.lastEdited,
      unitPrice: unitCents !== null ? centsToInput(unitCents) : row.unitPrice,
    };
  }
  return { ...row, lastEdited: changed === "total" ? "total" : row.lastEdited };
}

export function ExpenseItemsEditor({
  products,
  rows,
  onChange,
  onSuggestCategory,
  mode,
  onModeChange,
  editing,
  itemsError,
  readonly = false,
}: {
  products: readonly ProductCatalogEntry[];
  rows: ExpenseItemDraftRow[];
  onChange: (nextRows: ExpenseItemDraftRow[]) => void;
  onSuggestCategory?: (categoryId: string) => void;
  mode: "products" | "simple";
  onModeChange: (nextMode: "products" | "simple") => void;
  editing: boolean;
  itemsError?: string;
  readonly?: boolean;
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [activeOptionIndex, setActiveOptionIndex] = useState(-1);
  const [customUnitKeys, setCustomUnitKeys] = useState<Record<string, boolean>>({});
  const [manualUnitKeys, setManualUnitKeys] = useState<Record<string, boolean>>({});
  const productInputsRef = useRef<Record<string, HTMLInputElement | null>>({});
  const nextRowSeqRef = useRef(0);

  const itemsTotalCents = useMemo(() => {
    let sum = 0;
    for (const row of rows) {
      const cents = brlToCents(row.total);
      if (Number.isSafeInteger(cents) && cents > 0) sum += cents;
    }
    return sum;
  }, [rows]);

  const serializedJson = useMemo(() => serializeDraftRows(rows), [rows]);

  function updateRow(localKey: string, updater: (row: ExpenseItemDraftRow) => ExpenseItemDraftRow) {
    onChange(rows.map((r) => (r.localKey === localKey ? updater(r) : r)));
  }

  function applyExactCatalogDefaults(
    row: ExpenseItemDraftRow,
    entry: ProductCatalogEntry,
    options: { replaceName: boolean; fillLastPrice: boolean },
  ): ExpenseItemDraftRow {
    const useDefaultUnit = !row.unit.trim() || !manualUnitKeys[row.localKey];
    let nextRow: ExpenseItemDraftRow = {
      ...row,
      productId: entry.id,
      ...(options.replaceName ? { productName: entry.name } : {}),
      ...(useDefaultUnit && entry.defaultUnit ? { unit: entry.defaultUnit } : {}),
    };
    if (options.fillLastPrice && !row.unitPrice.trim() && !row.total.trim() && entry.lastUnitPriceCents && entry.lastUnitPriceCents > 0) {
      nextRow = resolveRowMath(
        { ...nextRow, unitPrice: centsToInput(entry.lastUnitPriceCents), lastEdited: "unitPrice" },
        "unitPrice",
      );
    }
    return nextRow;
  }

  function selectCatalogProduct(localKey: string, entry: ProductCatalogEntry) {
    updateRow(localKey, (row) => applyExactCatalogDefaults(row, entry, { replaceName: true, fillLastPrice: true }));
    if (entry.defaultCategoryId && onSuggestCategory) {
      onSuggestCategory(entry.defaultCategoryId);
    }
    setOpenKey(null);
    setActiveOptionIndex(-1);
  }

  function addRow() {
    nextRowSeqRef.current += 1;
    const empty = createEmptyItemRow(`item-add-${nextRowSeqRef.current}`);
    onChange([...rows, empty]);
    requestAnimationFrame(() => {
      productInputsRef.current[empty.localKey]?.focus();
    });
  }

  function removeRow(localKey: string) {
    setCustomUnitKeys((prev) => {
      if (!prev[localKey]) return prev;
      const next = { ...prev };
      delete next[localKey];
      return next;
    });
    setManualUnitKeys((prev) => {
      if (!prev[localKey]) return prev;
      const next = { ...prev };
      delete next[localKey];
      return next;
    });
    if (rows.length <= 1) {
      onChange([createEmptyItemRow()]);
      return;
    }
    onChange(rows.filter((r) => r.localKey !== localKey));
  }

  if (mode === "simple" && !readonly) {
    return (
      <div data-expense-items-editor="">
        <button
          className="inline-flex min-h-11 items-center gap-2 text-sm! font-semibold! text-[var(--accent)]"
          data-items-mode=""
          onClick={() => onModeChange("products")}
          type="button"
        >
          <Plus aria-hidden="true" size={18} />
          <span>Detalhar produtos (opcional)</span>
        </button>
        {editing ? <input name="itemsJson" type="hidden" value="[]" /> : null}
      </div>
    );
  }

  return (
    <div className="grid gap-1.5" data-expense-items-editor="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="field-label mb-0">
          <Package aria-hidden="true" className="mr-1.5 inline align-[-0.125em] text-[var(--muted)]" size={15} />
          <span>{mode === "products" ? "Produtos / Materiais" : "Modo simples (sem itens)"}</span>
        </span>
        {!readonly ? (
          <div className="flex items-center gap-2">
            <button
              className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-[var(--accent)] hover:underline"
              onClick={addRow}
              type="button"
            >
              <Plus aria-hidden="true" size={14} />
              <span>Adicionar produto</span>
            </button>
            <button
              className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)] transition-colors"
              data-items-mode=""
              onClick={() => onModeChange("simple")}
              type="button"
            >
              Sem itens
            </button>
          </div>
        ) : null}
      </div>

      {mode === "simple" ? (
        editing ? <input name="itemsJson" type="hidden" value="[]" /> : null
      ) : (
        <>
          <input name="itemsJson" type="hidden" value={serializedJson} />

          <div className="grid gap-2">
            {rows.map((row, index) => {
              const { exact, suggestions } = findMatchingProducts(row.productName, products, 5);
              const showDropdown = openKey === row.localKey && !readonly && suggestions.length > 0;
              const isCustomUnit = customUnitKeys[row.localKey] || (Boolean(row.unit) && !COMMON_UNIT_SET.has(row.unit));
              const normalizedTyped = normalizeProductName(row.productName);
              const isNewProduct = Boolean(normalizedTyped && !exact);
              const similarHint = !exact && normalizedTyped ? suggestions[0] : undefined;
              const highlightedIndex = showDropdown ? Math.min(activeOptionIndex, suggestions.length - 1) : -1;

              const rowHasContent = Boolean(row.productName.trim() || row.unitPrice.trim() || row.total.trim());
              const qtyNum = parseQuantityInput(row.quantity);
              const rowTotalCents = brlToCents(row.total);
              const hasItemError = Boolean(itemsError && rowHasContent);
              const productNameInvalid = hasItemError && !row.productName.trim();
              const qtyInvalid = hasItemError && (!Number.isFinite(qtyNum) || qtyNum <= 0);
              const unitInvalid = hasItemError && !row.unit.trim();
              const totalInvalid = hasItemError && (!Number.isSafeInteger(rowTotalCents) || rowTotalCents <= 0);

              return (
                <div
                  className="grid gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 sm:p-3"
                  key={row.localKey}
                >
                  {rows.length > 1 ? (
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-1.5">
                      <span className="text-xs font-semibold text-[var(--muted)] tabular-nums">Produto {index + 1}</span>
                      {!readonly ? (
                        <button
                          aria-label={`Remover produto ${index + 1}`}
                          className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-[var(--muted)] hover:text-[var(--danger-text)] transition-colors"
                          onClick={() => removeRow(row.localKey)}
                          type="button"
                        >
                          <Trash2 aria-hidden="true" size={14} />
                          <span>Remover</span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  <div
                    className="relative grid gap-1.5 min-w-0"
                    onBlurCapture={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setOpenKey((curr) => (curr === row.localKey ? null : curr));
                        setActiveOptionIndex(-1);
                        if (exact && !readonly) {
                          updateRow(row.localKey, (curr) =>
                            applyExactCatalogDefaults(curr, exact, { replaceName: false, fillLastPrice: true }),
                          );
                        }
                      }
                    }}
                  >
                    <FieldLabel htmlFor={`item-name-${row.localKey}`}>Produto ou material</FieldLabel>
                    <Input
                      aria-activedescendant={
                        showDropdown && highlightedIndex >= 0 ? `item-option-${row.localKey}-${highlightedIndex}` : undefined
                      }
                      aria-autocomplete="list"
                      aria-controls={showDropdown ? `item-listbox-${row.localKey}` : undefined}
                      aria-describedby={productNameInvalid ? "expense-error-items" : undefined}
                      aria-expanded={showDropdown}
                      aria-invalid={productNameInvalid || undefined}
                      autoCapitalize="sentences"
                      autoComplete="off"
                      enterKeyHint="next"
                      id={`item-name-${row.localKey}`}
                      maxLength={120}
                      onChange={(e) => {
                        const value = e.target.value;
                        const match = products.find((p) => normalizeProductName(p.name) === normalizeProductName(value));
                        updateRow(row.localKey, (curr) => {
                          const next = { ...curr, productName: value, productId: match?.id };
                          return match
                            ? applyExactCatalogDefaults(next, match, { replaceName: false, fillLastPrice: false })
                            : next;
                        });
                        if (match?.defaultCategoryId && onSuggestCategory) {
                          onSuggestCategory(match.defaultCategoryId);
                        }
                        setActiveOptionIndex(-1);
                        setOpenKey(row.localKey);
                      }}
                      onFocus={() => {
                        setActiveOptionIndex(-1);
                        setOpenKey(row.localKey);
                      }}
                      onKeyDown={(e) => {
                        if (readonly) return;
                        if (e.key === "ArrowDown" && suggestions.length > 0) {
                          e.preventDefault();
                          setOpenKey(row.localKey);
                          setActiveOptionIndex((prev) => (prev + 1) % suggestions.length);
                        } else if (e.key === "ArrowUp" && showDropdown && suggestions.length > 0) {
                          e.preventDefault();
                          setActiveOptionIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
                        } else if (e.key === "Enter" && showDropdown && highlightedIndex >= 0) {
                          e.preventDefault();
                          selectCatalogProduct(row.localKey, suggestions[highlightedIndex]);
                        } else if (e.key === "Escape" && showDropdown) {
                          e.preventDefault();
                          setOpenKey(null);
                          setActiveOptionIndex(-1);
                        }
                      }}
                      placeholder="Ex.: Cimento CP-II 50kg, Areia média, Cabo 2,5mm"
                      readOnly={readonly}
                      ref={(el) => {
                        productInputsRef.current[row.localKey] = el;
                      }}
                      role="combobox"
                      value={row.productName}
                    />

                    {showDropdown ? (
                      <div
                        aria-label="Produtos cadastrados"
                        className="absolute top-full left-0 right-0 z-20 mt-1 max-h-60 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-1 shadow-[var(--shadow-md)]"
                        id={`item-listbox-${row.localKey}`}
                        role="listbox"
                      >
                        {suggestions.map((entry, idx) => {
                          const isHighlighted = idx === highlightedIndex;
                          return (
                            <button
                              aria-selected={row.productId === entry.id || isHighlighted}
                              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-[var(--surface-soft)] ${
                                isHighlighted ? "bg-[var(--surface-soft)] ring-1 ring-[var(--action)]" : ""
                              }`}
                              id={`item-option-${row.localKey}-${idx}`}
                              key={entry.id}
                              onClick={() => selectCatalogProduct(row.localKey, entry)}
                              onMouseDown={(event) => {
                                event.preventDefault();
                              }}
                              role="option"
                              tabIndex={-1}
                              type="button"
                            >
                              <span className="min-w-0 truncate font-semibold text-[var(--text)]">{entry.name}</span>
                              <span className="shrink-0 text-xs text-[var(--muted)] tabular-nums">
                                {entry.defaultUnit}
                                {entry.lastUnitPriceCents ? ` · ${formatBRL(entry.lastUnitPriceCents)}` : ""}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}

                    {exact ? (
                      <p className="inline-flex items-center gap-1 text-xs font-medium text-[var(--success-text)]">
                        <Check aria-hidden="true" size={13} />
                        <span>Padronizado: {exact.name}</span>
                      </p>
                    ) : similarHint && !showDropdown && !readonly ? (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--muted)]">
                        <span>Já cadastrado:</span>
                        <button
                          className="inline-flex min-h-11 items-center rounded-full border border-[var(--line)] bg-[var(--surface-soft)] px-3 py-1 font-semibold text-[var(--accent)] hover:border-[var(--action)] transition-colors"
                          onClick={() => selectCatalogProduct(row.localKey, similarHint)}
                          type="button"
                        >
                          Usar “{similarHint.name}”
                        </button>
                      </div>
                    ) : isNewProduct ? (
                      <p className="text-xs text-[var(--muted)]">Novo produto — será padronizado no catálogo desta obra.</p>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-[5.5rem_6.5rem_1fr_1fr]">
                    <div className="grid gap-1.5 min-w-0">
                      <FieldLabel htmlFor={`item-qty-${row.localKey}`}>Qtd</FieldLabel>
                      <Input
                        aria-describedby={qtyInvalid ? "expense-error-items" : undefined}
                        aria-invalid={qtyInvalid || undefined}
                        className="tabular-nums"
                        enterKeyHint="next"
                        id={`item-qty-${row.localKey}`}
                        inputMode="decimal"
                        onChange={(e) => {
                          const value = e.target.value;
                          updateRow(row.localKey, (curr) => resolveRowMath({ ...curr, quantity: value }, "quantity"));
                        }}
                        placeholder="1"
                        readOnly={readonly}
                        value={row.quantity}
                      />
                    </div>

                    <div className="grid gap-1.5 min-w-0">
                      <FieldLabel htmlFor={`item-unit-${row.localKey}`}>Unidade</FieldLabel>
                      {isCustomUnit ? (
                        <div className="flex gap-1 min-w-0">
                          <Input
                            aria-describedby={unitInvalid ? "expense-error-items" : undefined}
                            aria-invalid={unitInvalid || undefined}
                            id={`item-unit-${row.localKey}`}
                            maxLength={20}
                            onChange={(e) => {
                              setManualUnitKeys((prev) => ({ ...prev, [row.localKey]: true }));
                              updateRow(row.localKey, (curr) => ({ ...curr, unit: e.target.value }));
                            }}
                            placeholder="un"
                            readOnly={readonly}
                            value={row.unit}
                          />
                          {!readonly ? (
                            <button
                              aria-label="Voltar para lista de unidades"
                              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[var(--input-border)] px-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)]"
                              onClick={() => {
                                setCustomUnitKeys((prev) => ({ ...prev, [row.localKey]: false }));
                                setManualUnitKeys((prev) => ({ ...prev, [row.localKey]: true }));
                                updateRow(row.localKey, (curr) => ({
                                  ...curr,
                                  unit: COMMON_UNIT_SET.has(curr.unit) ? curr.unit : "un",
                                }));
                              }}
                              type="button"
                            >
                              ×
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <select
                          aria-describedby={unitInvalid ? "expense-error-items" : undefined}
                          aria-invalid={unitInvalid || undefined}
                          className="ui-input"
                          disabled={readonly}
                          id={`item-unit-${row.localKey}`}
                          onChange={(e) => {
                            setManualUnitKeys((prev) => ({ ...prev, [row.localKey]: true }));
                            if (e.target.value === "__custom__") {
                              setCustomUnitKeys((prev) => ({ ...prev, [row.localKey]: true }));
                              updateRow(row.localKey, (curr) => ({ ...curr, unit: "" }));
                              return;
                            }
                            updateRow(row.localKey, (curr) => ({ ...curr, unit: e.target.value }));
                          }}
                          value={COMMON_UNIT_SET.has(row.unit) ? row.unit : "un"}
                        >
                          {COMMON_PRODUCT_UNITS.map((unit) => (
                            <option key={unit} value={unit}>{unit}</option>
                          ))}
                          <option value="__custom__">Outra…</option>
                        </select>
                      )}
                    </div>

                    <div className="grid gap-1.5 min-w-0">
                      <FieldLabel htmlFor={`item-unit-price-${row.localKey}`}>Valor unit. (R$)</FieldLabel>
                      <Input
                        className="tabular-nums"
                        enterKeyHint="next"
                        id={`item-unit-price-${row.localKey}`}
                        inputMode="decimal"
                        onBlur={() => {
                          const cents = brlToCents(row.unitPrice);
                          if (!readonly && Number.isSafeInteger(cents) && cents >= 0) {
                            updateRow(row.localKey, (curr) => ({ ...curr, unitPrice: centsToInput(cents) }));
                          }
                        }}
                        onChange={(e) => {
                          const value = e.target.value;
                          updateRow(row.localKey, (curr) => resolveRowMath({ ...curr, unitPrice: value }, "unitPrice"));
                        }}
                        placeholder="0,00"
                        readOnly={readonly}
                        value={row.unitPrice}
                      />
                    </div>

                    <div className="grid gap-1.5 min-w-0">
                      <FieldLabel htmlFor={`item-total-${row.localKey}`}>Total item (R$)</FieldLabel>
                      <Input
                        aria-describedby={totalInvalid ? "expense-error-items" : undefined}
                        aria-invalid={totalInvalid || undefined}
                        className="tabular-nums font-semibold"
                        enterKeyHint="next"
                        id={`item-total-${row.localKey}`}
                        inputMode="decimal"
                        onBlur={() => {
                          const cents = brlToCents(row.total);
                          if (!readonly && Number.isSafeInteger(cents) && cents > 0) {
                            updateRow(row.localKey, (curr) => ({ ...curr, total: centsToInput(cents) }));
                          }
                        }}
                        onChange={(e) => {
                          const value = e.target.value;
                          updateRow(row.localKey, (curr) => resolveRowMath({ ...curr, total: value }, "total"));
                        }}
                        placeholder="0,00"
                        readOnly={readonly}
                        value={row.total}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {itemsError ? <FieldError id="expense-error-items">{itemsError}</FieldError> : null}

          {itemsTotalCents > 0 ? (
            <p className="text-right text-xs sm:text-sm font-semibold text-[var(--text)]">
              {rows.filter((r) => r.productName.trim()).length || rows.length}{" "}
              {(rows.filter((r) => r.productName.trim()).length || rows.length) === 1 ? "produto" : "produtos"} · Soma:{" "}
              <NumericText>{formatBRL(itemsTotalCents)}</NumericText>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
