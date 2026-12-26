import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  access: vi.fn(),
  archived: false,
  services: {
    saveExpense: vi.fn(),
    findPossibleDuplicate: vi.fn(),
    markExpensePaid: vi.fn(),
    saveCategory: vi.fn(),
    deleteCategory: vi.fn(),
    saveBudgetItem: vi.fn(),
    renameWorkProduct: vi.fn(),
    mergeWorkProducts: vi.fn(),
    deleteWorkProduct: vi.fn(),
    registerPayment: vi.fn(),
    reversePayment: vi.fn(),
    attachReceipts: vi.fn(),
    countReceipts: vi.fn(),
    deleteExpenseWithReceipts: vi.fn(),
    receiptFilesError: vi.fn(),
    removeReceipt: vi.fn(),
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/supabase/server", () => ({ getSession: mocks.session }));
vi.mock("@/modules/sharing/access", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getWorkAccess: mocks.access,
}));
vi.mock("@/modules/works/archived", () => ({ ARCHIVED_WORK_ERROR: "arquivada", isArchivedWork: async () => mocks.archived }));
vi.mock("@/modules/expenses/service", () => mocks.services);
vi.mock("@/modules/expenses/receipts", () => mocks.services);
vi.mock("@/modules/expenses/payments", () => mocks.services);

import {
  deleteWorkProductAction,
  mergeWorkProductsAction,
  renameWorkProductAction,
} from "@/modules/expenses/actions";
import { expenseFormToInput } from "@/modules/expenses/form-input";
import { draftFromFormData, draftToFormData } from "@/modules/expenses/offline-draft";
import {
  computeItemTotalCents,
  computeUnitPriceCents,
  findMatchingProducts,
  formatQuantityBR,
  normalizeProductName,
  parseQuantityInput,
  quantityToInput,
  summarizeItemsDescription,
  type ProductCatalogEntry,
} from "@/modules/expenses/products";
import { expenseInputSchema } from "@/modules/expenses/schema";
import { ExpenseForm } from "@/modules/expenses/expense-form";
import { ProductConsolidation } from "@/modules/expenses/product-consolidation";
import { NOT_SIGNED_IN } from "@/modules/shared/result";
import { READ_ONLY_ERROR } from "@/modules/sharing/invite";

const WORK = "11111111-1111-4111-8111-111111111111";
const CAT = "22222222-2222-4222-8222-222222222222";
const PROD_1 = "33333333-3333-4333-8333-333333333333";
const PROD_2 = "44444444-4444-4444-8444-444444444444";

describe("normalização e catálogo de produtos", () => {
  it("normaliza variações de maiúsculas, acentos, hífens e espaços extras", () => {
    expect(normalizeProductName("  Cimento   CP-II 50kg ")).toBe("cimento cp ii 50kg");
    expect(normalizeProductName("cimento cp ii 50kg")).toBe("cimento cp ii 50kg");
    expect(normalizeProductName("Tijolo Cerâmico 8 Furos")).toBe("tijolo ceramico 8 furos");
    expect(normalizeProductName("tijolo  ceramico  8  furos")).toBe("tijolo ceramico 8 furos");
  });

  it("encontra correspondência exata e sugestões ordenadas por relevância", () => {
    const catalog: ProductCatalogEntry[] = [
      { id: PROD_1, name: "Cimento CP-II 50kg", defaultUnit: "sc", defaultCategoryId: CAT, lastUnitPriceCents: 3800 },
      { id: PROD_2, name: "Areia Média Lavada", defaultUnit: "m³", defaultCategoryId: CAT, lastUnitPriceCents: 14000 },
    ];
    expect(findMatchingProducts("cimento cp ii 50kg", catalog).exact?.id).toBe(PROD_1);
    const partial = findMatchingProducts("cimento", catalog);
    expect(partial.exact).toBeNull();
    expect(partial.suggestions.map((s) => s.id)).toEqual([PROD_1]);
  });

  it("converte e formata quantidades decimais em pt-BR", () => {
    expect(parseQuantityInput("10")).toBe(10);
    expect(parseQuantityInput("1,5")).toBe(1.5);
    expect(parseQuantityInput("1.250,375")).toBe(1250.375);
    expect(parseQuantityInput("abc")).toBeNaN();
    // ponto seguido de três dígitos é milhar, como em parseBRL; os demais seguem decimais
    expect(parseQuantityInput("1.000")).toBe(1000);
    expect(parseQuantityInput("12.500")).toBe(12_500);
    expect(parseQuantityInput("1.000.000")).toBe(1_000_000);
    expect(parseQuantityInput("1.5")).toBe(1.5);
    expect(parseQuantityInput("0.500")).toBe(0.5);
    expect(parseQuantityInput(quantityToInput(1.125))).toBe(1.125);
    expect(formatQuantityBR(1.5)).toBe("1,5");
    expect(formatQuantityBR(10)).toBe("10");
    expect(quantityToInput(2.25)).toBe("2,25");
  });

  it("calcula total do item e preço unitário com arredondamento em centavos", () => {
    expect(computeItemTotalCents(10, 3850)).toBe(38500);
    expect(computeItemTotalCents(1.5, 14000)).toBe(21000);
    expect(computeUnitPriceCents(10, 38500)).toBe(3850);
    expect(computeUnitPriceCents(3, 1000)).toBe(333);
  });

  it("resume itens na descrição da despesa respeitando 200 caracteres", () => {
    expect(summarizeItemsDescription([{ productName: "Cimento CP-II", quantity: 10, unit: "sc" }])).toBe("Cimento CP-II (10 sc)");
    expect(
      summarizeItemsDescription([
        { productName: "Cimento CP-II", quantity: 10, unit: "sc" },
        { productName: "Areia Média", quantity: 2, unit: "m³" },
      ]),
    ).toBe("Cimento CP-II, Areia Média");
    expect(
      summarizeItemsDescription([
        { productName: "Cimento CP-II", quantity: 10, unit: "sc" },
        { productName: "Areia Média", quantity: 2, unit: "m³" },
        { productName: "Brita 1", quantity: 2, unit: "m³" },
      ]),
    ).toBe("Cimento CP-II + 2 itens");
  });
});

describe("form-input, schema e rascunho offline com itens", () => {
  it("lê itemsJson, calcula amountCents e gera descrição quando omitidos", () => {
    const body = new FormData();
    body.set("workId", WORK);
    body.set("categoryId", CAT);
    body.set("occurredOn", "2026-11-10");
    body.set(
      "itemsJson",
      JSON.stringify([
        { productId: PROD_1, productName: "Cimento CP-II 50kg", quantity: "10", unit: "sc", unitPrice: "38,00", total: "" },
        { productName: "Areia média", quantity: "2", unit: "m³", unitPrice: "", total: "280,00" },
      ]),
    );
    const input = expenseFormToInput(body);
    expect(input.amountCents).toBe(66000);
    expect(input.description).toBe("Cimento CP-II 50kg, Areia média");
    const parsed = expenseInputSchema.safeParse(input);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.items).toHaveLength(2);
    expect(parsed.data.items?.[0].totalCents).toBe(38000);
    expect(parsed.data.items?.[1].unitPriceCents).toBe(14000);
  });

  it("limpa itens na edição quando itemsJson vem []", () => {
    const body = new FormData();
    body.set("id", PROD_1);
    body.set("workId", WORK);
    body.set("categoryId", CAT);
    body.set("occurredOn", "2026-11-10");
    body.set("amount", "100,00");
    body.set("description", "Frete");
    body.set("itemsJson", "[]");
    const input = expenseFormToInput(body);
    expect(input.items).toEqual([]);
  });

  it("preserva itemsJson no rascunho offline e restaura no FormData", () => {
    const body = new FormData();
    body.set("workId", WORK);
    body.set("amount", "380,00");
    body.set("description", "Cimento (10 sc)");
    body.set("itemsJson", '[{"productName":"Cimento","quantity":"10","unit":"sc","unitPrice":"38,00","total":"380,00"}]');
    const draft = draftFromFormData(body);
    expect(draft.itemsJson).toContain("Cimento");
    expect(draftToFormData(draft).get("itemsJson")).toBe(draft.itemsJson);
  });
});

describe("actions de padronização de produtos (somente dono)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.archived = false;
    mocks.session.mockResolvedValue({ db: {}, userId: "user" });
    mocks.access.mockResolvedValue({ role: "owner", ownerId: "user" });
  });

  const makeForm = (extra: Record<string, string>) => {
    const f = new FormData();
    f.set("workId", WORK);
    for (const [k, v] of Object.entries(extra)) f.set(k, v);
    return f;
  };

  it("exige sessão e papel owner", async () => {
    const cases: [typeof renameWorkProductAction, Record<string, string>][] = [
      [renameWorkProductAction, { productId: PROD_1, name: "Cimento", defaultUnit: "sc" }],
      [mergeWorkProductsAction, { sourceId: PROD_1, targetId: PROD_2 }],
      [deleteWorkProductAction, { productId: PROD_1 }],
    ];
    for (const [action, fields] of cases) {
      mocks.session.mockResolvedValue(null);
      expect(await action({}, makeForm(fields))).toEqual(NOT_SIGNED_IN);
      mocks.session.mockResolvedValue({ db: {}, userId: "user" });
      for (const role of ["launcher", "viewer"]) {
        mocks.access.mockResolvedValue({ role, ownerId: "owner" });
        expect(await action({}, makeForm(fields))).toEqual({ error: READ_ONLY_ERROR });
      }
    }
    expect(mocks.services.renameWorkProduct).not.toHaveBeenCalled();
    expect(mocks.services.mergeWorkProducts).not.toHaveBeenCalled();
    expect(mocks.services.deleteWorkProduct).not.toHaveBeenCalled();
  });

  it("bloqueia padronização e exclusão em obra arquivada", async () => {
    mocks.archived = true;
    expect(await renameWorkProductAction({}, makeForm({ productId: PROD_1, name: "Cimento", defaultUnit: "sc" }))).toEqual({
      error: "arquivada",
    });
    expect(await mergeWorkProductsAction({}, makeForm({ sourceId: PROD_1, targetId: PROD_2 }))).toEqual({ error: "arquivada" });
    expect(await deleteWorkProductAction({}, makeForm({ productId: PROD_1 }))).toEqual({ error: "arquivada" });
    expect(mocks.services.renameWorkProduct).not.toHaveBeenCalled();
    expect(mocks.services.mergeWorkProducts).not.toHaveBeenCalled();
    expect(mocks.services.deleteWorkProduct).not.toHaveBeenCalled();
  });
});

describe("renderização SSR de ExpenseForm e ProductConsolidation", () => {
  it("renderiza editor estruturado de produtos no formulário de despesa com combobox acessível", () => {
    const html = renderToStaticMarkup(
      React.createElement(ExpenseForm, {
        workId: WORK,
        categories: [{ id: CAT, name: "Materiais", kind: "material" }],
        counterparties: ["Depósito Central"],
        recentCounterparties: ["Depósito Central"],
        products: [{ id: PROD_1, name: "Cimento CP-II 50kg", defaultUnit: "sc", defaultCategoryId: CAT, lastUnitPriceCents: 3800 }],
        values: { amount: "", counterparty: "", description: "", notes: "", occurredOn: "2026-11-29" },
      }),
    );
    expect(html).toContain("Produtos / Materiais");
    expect(html).toContain("Adicionar produto");
    expect(html).toContain("Valor unit. (R$)");
    expect(html).toContain("Total item (R$)");
    expect(html).toContain('role="combobox"');
    expect(html).toContain("data-expense-items-editor");
  });

  it("recolhe os produtos quando não há item e abre sozinho quando a despesa já tem itens", () => {
    const render = (initialItems: object[]) => renderToStaticMarkup(
      React.createElement(ExpenseForm, {
        workId: WORK,
        categories: [{ id: CAT, name: "Materiais", kind: "material" }],
        counterparties: [],
        recentCounterparties: [],
        initialItems: initialItems as never,
        values: { id: PROD_1, amount: "38,00", counterparty: "", description: "Cimento", notes: "", occurredOn: "2026-11-29" },
      }),
    );
    const newExpense = renderToStaticMarkup(
      React.createElement(ExpenseForm, {
        workId: WORK,
        categories: [{ id: CAT, name: "Materiais", kind: "material" }],
        counterparties: [],
        recentCounterparties: [],
        values: { amount: "", counterparty: "", description: "", notes: "", occurredOn: "2026-11-29" },
      }),
    );
    // O <details> dos produtos é o que envolve o editor: o último aberto antes dele.
    const productsTag = (html: string) => html.slice(0, html.indexOf("data-expense-items-editor")).match(/<details[^>]*>/g)?.at(-1);

    expect(newExpense).toContain("Detalhar produtos (opcional)");
    expect(productsTag(newExpense)).not.toContain("open");
    expect(productsTag(render([{ productId: PROD_1, productName: "Cimento", quantity: 1, unit: "sc", unitPriceCents: 3800, totalCents: 3800 }]))).toContain('open=""');
  });

  it("não envia produtos quando a leitura deles falhou, para salvar não apagar os que existem", () => {
    const render = (initialItems: null | []) => renderToStaticMarkup(
      React.createElement(ExpenseForm, {
        workId: WORK,
        categories: [{ id: CAT, name: "Materiais", kind: "material" }],
        counterparties: [],
        recentCounterparties: [],
        initialItems,
        values: { id: PROD_1, amount: "38,00", counterparty: "", description: "Cimento", notes: "", occurredOn: "2026-11-29" },
      }),
    );
    expect(render([])).toContain('name="itemsJson"');
    expect(render(null)).not.toContain('name="itemsJson"');
    expect(render(null)).toContain("Não foi possível carregar os produtos desta despesa");
  });

  it("renderiza tabela consolidada sem data-actions sobreposto e com aviso de não detalhados", () => {
    const html = renderToStaticMarkup(
      React.createElement(ProductConsolidation, {
        workId: WORK,
        canManage: true,
        categories: [{ id: CAT, name: "Materiais" }],
        filterParams: {},
        summary: {
          products: [
            {
              productId: PROD_1,
              name: "Cimento CP-II 50kg",
              defaultUnit: "sc",
              defaultCategoryId: CAT,
              purchaseCount: 3,
              totalCents: 114000,
              minUnitPriceCents: 3600,
              maxUnitPriceCents: 4000,
              lastUnitPriceCents: 3800,
              lastPurchasedOn: "2026-11-20",
              categoryIds: [CAT],
              units: [{ unit: "sc", qty: 30, totalCents: 114000 }],
            },
          ],
          totalProductsCents: 114000,
          unitemizedCount: 1,
          unitemizedCents: 25000,
        },
      }),
    );
    expect(html).toContain("Cimento CP-II 50kg");
    expect(html).toContain("30 sc");
    expect(html).toContain("1.140,00");
    expect(html).toContain("Padronizar");
    expect(html).toContain("product-actions-cell");
    expect(html).not.toContain('data-actions=""');
    expect(html).toContain("1 lançamento sem produtos detalhados");
  });
});
