import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/modules/works/summary", () => ({ loadWorkSummary: vi.fn() }));
import { loadWorkSummary } from "@/modules/works/summary";
import { LauncherHome } from "@/modules/dashboard/launcher-home";
import WorkSummaryPage from "@/app/(private)/obras/[workId]/page";
const work = { id: "work", name: "Obra com nome longo", status: "active", expected_end_on: "2099-01-01" };
const success = { ok: true, data: [] };
const data = () => [
  { data: [{ category_id: "c", name: "Materiais", planned_cents: 900000000000, spent_cents: 123456789012 }], error: null },
  { data: [{ month: "2026-01-01", spent_cents: 123456789012, paid_cents: 100000000000, pending_cents: 23456789012 }], error: null },
  { totalCents: 23456789012, count: 1, overdueCount: 0, upcoming: [] }, success, success, success,
];
async function page(role = "owner", rows = data(), status = "active") {
  vi.mocked(loadWorkSummary).mockResolvedValue({ db: {}, work: { ...work, status }, role, data: rows } as never);
  return WorkSummaryPage({ params: Promise.resolve({ workId: "work" }), searchParams: Promise.resolve({}) });
}
async function html(role = "owner", rows = data(), status = "active") {
  return renderToStaticMarkup(await page(role, rows, status)).replaceAll("\u00a0", " ");
}
beforeEach(() => vi.clearAllMocks());
// Source contract only, not browser layout proof: hiding the first grid child
// must also remove its auto row, keeping the track in the definite-height row.
it("owns two chart rows when compact money labels are removed", () => {
  const css = readFileSync("src/app/(private)/obras/[workId]/summary.module.css", "utf8");
  expect(css).toContain(".monthly :global(.month-chart-value) { display: none; }");
  expect(css).toContain(".monthly :global(.month-chart-item) { grid-template-rows: 8rem auto; }");
});
// Removing the native disclosure, or conditionally mounting settings, breaks this contract.
it("owner settings are mounted inside a closed native disclosure", async () => {
  const markup = await html();
  const disclosure = markup.match(/<details\b[^>]*>([\s\S]*?)<\/details>/);
  expect(disclosure).not.toBeNull();
  expect(disclosure![0]).not.toMatch(/<details[^>]*\sopen(?:=|\s|>)/);
  expect(disclosure![1]).toMatch(/<summary[^>]*>Ajustes da obra<\/summary>/);
  expect(disclosure![1]).toContain('id="work-name"');
  expect(disclosure![1]).toContain('value="Obra com nome longo"');
});
// Reordering settings or projection above the data interrupts the approved data-first flow.
it("orders totals, payables, twelve-month chart, categories, projection, then settings", async () => {
  const markup = await html();
  const labels = ["Gasto total", 'id="payables-title"', 'class="month-chart"', "Previsto e gasto por categoria", 'id="projection-title"', "<details"];
  const indices = labels.map(label => markup.indexOf(label));
  expect(indices.every(index => index >= 0)).toBe(true);
  expect(indices).toEqual([...indices].sort((a, b) => a - b));
  const monthly = markup.match(/<table[^>]*><caption>Gasto por mês, últimos 12 meses<\/caption>[\s\S]*?<\/table>/);
  expect(monthly).not.toBeNull();
  expect(monthly![0].match(/<tbody>([\s\S]*?)<\/tbody>/)![1].match(/<tr>/g)).toHaveLength(12);
});
it("keeps full financial values, not rounded or truncated amounts", async () => {
  const markup = await html();
  for (const value of ["R$ 1.234.567.890,12", "R$ 1.000.000.000,00", "R$ 234.567.890,12", "R$ 9.000.000.000,00"]) expect(markup).toContain(value);
});
// A failed financial read must not swallow independent owner settings failures.
it.each([3, 4, 5])("keeps settings failure %i outside closed details even when totals fail", async index => {
  const rows = data();
  rows[0] = { data: null, error: { message: "failed" } } as never;
  rows[index] = { ok: false, error: "failed" } as never;
  const markup = await html("owner", rows);
  const beforeDetails = markup.slice(0, markup.indexOf("<details"));
  const label = { 3: "pessoas com acesso", 4: "convites", 5: "links públicos" }[index];
  expect(beforeDetails).toContain("Não foi possível carregar os totais");
  expect(beforeDetails).toContain("Não foi possível carregar " + label);
  expect(beforeDetails).toMatch(new RegExp('role="status">Não foi possível carregar ' + label));
  expect(markup).not.toContain("Gasto total");
  expect(markup).toContain('id="work-name"');
});
it("payables failure remains independent of successful totals", async () => {
  const rows = data();
  rows[2] = null as never;
  const markup = await html("owner", rows);
  expect(markup).toContain("Gasto total");
  expect(markup).toContain("Não foi possível carregar as contas a pagar");
  expect(markup).toContain("<details");
});
it("viewer receives data but no owner disclosure or controls", async () => {
  const markup = await html("viewer");
  expect(markup).toContain("Gasto total");
  expect(markup).not.toContain("Ajustes da obra");
  expect(markup).not.toContain("Nova despesa");
});
it("archived owner retains settings without new-expense action", async () => {
  const markup = await html("owner", data(), "archived");
  expect(markup).toContain("<details");
  expect(markup).toContain("Reativar");
  expect(markup).not.toContain("Nova despesa");
});
it("launcher retains its independent home instead of financial summary", async () => {
  expect((await page("launcher")).type).toBe(LauncherHome);
});
