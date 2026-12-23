import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({
  result: null as unknown,
  summary: null as unknown,
  page: vi.fn(),
  summaryFn: vi.fn(),
  productsFn: vi.fn(),
  role: "owner",
}));
vi.mock("@/modules/expenses/service", () => ({
  EXPENSE_PAGE_SIZE: 50,
  listExpensesPage: h.page,
  listExpensesFilteredPage: h.page,
  getWorkProductSummary: h.summaryFn,
  listWorkProducts: h.productsFn,
  listExpenses: vi.fn(async () => []),
}));
vi.mock("@/modules/works/queries", () => ({
  listCategories: vi.fn(async () => ({ data: [] })),
  loadWorkData: vi.fn(async (_id, loader) => ({ work: { id: "work", name: "Casa", status: "active" }, role: h.role, data: await loader({}) })),
}));
vi.mock("@/modules/expenses/mark-paid-button", () => ({ MarkPaidButton: () => null, PaidNotice: () => null }));
import ExpensesPage from "@/app/(private)/obras/[workId]/despesas/page";
const item = {
  id: "expense",
  occurred_on: "2026-10-01",
  amount_cents: 100,
  description: "Última despesa",
  counterparty: null,
  category_id: "cat",
  paid: true,
  due_on: null,
  partial: false,
  paid_cents: 100,
  items: [],
};
async function render(pagina = "999", situacao = "pagas", extra: { visao?: string; produto?: string } = {}) {
  return renderToStaticMarkup(
    await ExpensesPage({
      params: Promise.resolve({ workId: "work" }),
      searchParams: Promise.resolve({ pagina, mes: "2026-10", situacao, ...extra }),
    }),
  );
}
describe("expense page database pagination", () => {
  beforeEach(() => {
    h.role = "owner";
    h.page.mockReset().mockImplementation(async () => h.result);
    h.summaryFn.mockReset().mockImplementation(async () => h.summary);
    h.productsFn.mockReset().mockResolvedValue([]);
  });
  it("renders only the returned page with full count, sum and database-clamped navigation", async () => {
    h.result = { expenses: [item], count: 1051, totalCents: 105100, page: 22 };
    const html = await render();
    expect(h.page).toHaveBeenCalledWith({}, "work", { month: "2026-10", categoryId: undefined, productId: undefined, situation: "pagas" }, 999);
    expect(html).toContain("1051");
    expect(html).toContain("despesas");
    expect(html).toContain("Total pago:");
    expect(html).toContain("1.051,00");
    expect(html).toContain("Última despesa");
    expect(html).toContain("Página 22 de 22");
    expect(html).toContain("mes=2026-10&amp;situacao=pagas&amp;pagina=21");
    expect(html).not.toContain("Próxima");
  });
  it("shows failure without a misleading total, empty state or navigation", async () => {
    h.result = null;
    const html = await render();
    expect(html).toContain("Não foi possível carregar as despesas");
    expect(html).not.toContain("Total:");
    expect(html).not.toContain("Sem despesas");
    expect(html).not.toContain('aria-label="Paginação"');
  });
  it("rotula o total conforme a situação do filtro", async () => {
    h.result = { expenses: [item], count: 1, totalCents: 100, page: 1 };
    expect(await render("1", "a-pagar")).toContain("Saldo a pagar:");
    expect(await render("1", "")).toContain("Total:");
  });
  it("keeps launcher totals hidden and hides Por produto tab for launcher", async () => {
    h.role = "launcher";
    h.result = { expenses: [item], count: 1, totalCents: 100, page: 1 };
    const html = await render();
    expect(html).not.toContain("Total:");
    expect(html).not.toContain("Por produto");
  });
  it("renders consolidated Por produto view for owner and viewer", async () => {
    h.summary = {
      products: [
        {
          productId: "11111111-1111-4111-8111-111111111111",
          name: "Cimento CP-II 50kg",
          defaultUnit: "sc",
          defaultCategoryId: null,
          purchaseCount: 2,
          totalCents: 76000,
          minUnitPriceCents: 3800,
          maxUnitPriceCents: 3800,
          lastUnitPriceCents: 3800,
          lastPurchasedOn: "2026-10-15",
          categoryIds: [],
          units: [{ unit: "sc", qty: 20, totalCents: 76000 }],
        },
      ],
      totalProductsCents: 76000,
      unitemizedCount: 0,
      unitemizedCents: 0,
    };
    const html = await render("1", "", { visao: "produtos" });
    expect(html).toContain("Cimento CP-II 50kg");
    expect(html).toContain("20 sc");
    expect(html).toContain("760,00");
    expect(html).toContain("Total em produtos:");
  });
});
