import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { AxeResults } from "axe-core";
import { formatBRL, formatMonthBR } from "../src/lib/format";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Database } from "../src/types/database.generated";
import { createWork, signIn, waitForPrivateHydration } from "./helpers";
import { createLocalE2EUser, type LocalE2EUser } from "./local-supabase";
import { assertLocalE2EUrl, localE2ETarget } from "./local-target";

// Gate B capture/behavior evidence, not approved visual baselines or AT proof.
// Parent runs this explicitly after task1/task2; never import the runner config here.
const categories = [
  { name: "Materiais", planned: 3000000, spent: 2400000 },
  { name: "Mão de obra", planned: 2600000, spent: 1664000 },
  { name: "Instalações", planned: 1400000, spent: 800000 },
] as const;
const money = formatBRL;
const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const monthDate = (today: string, offset: number) => {
  const date = new Date(today.slice(0, 7) + "-01T12:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
};

function assertIsolatedTarget(baseURL: string | undefined) {
  expect(process.env.CONSTRULINK_E2E_CONFIG, "Gate B needs real local Auth").toBe("valid");
  const target = localE2ETarget();
  expect(["58521", "57421"], "Never use default Supabase 56321").toContain(target.port);
  assertLocalE2EUrl(process.env.CONSTRULINK_E2E_SUPABASE_URL ?? "");
  const app = new URL(baseURL ?? "");
  expect(app.protocol).toBe("http:");
  expect(["localhost", "127.0.0.1"]).toContain(app.hostname);
  expect(app.username + app.password).toBe("");
  return { appOrigin: app.origin, apiOrigin: new URL(process.env.CONSTRULINK_E2E_SUPABASE_URL!).origin };
}

async function seed(owner: LocalE2EUser, workId: string, today: string) {
  // createWork creates the production default categories. Keep them intact, add only
  // the missing fictional category, and seed as the authenticated owner (RLS applies).
  const defaults = await owner.client.from("categories").select("id,name").eq("work_id", workId);
  if (defaults.error) throw defaults.error;
  const ids = new Map<string, string>(defaults.data.map(row => [row.name as string, row.id as string]));
  expect(ids.has("Materiais") && ids.has("Mão de obra")).toBe(true);
  const installation: Database["public"]["Tables"]["categories"]["Insert"] = {
    owner_id: owner.id, work_id: workId, name: "Instalações", kind: "other", position: 5,
  };
  const added = await owner.client.from("categories").insert(installation).select("id").single();
  if (added.error) throw added.error;
  ids.set("Instalações", added.data.id);
  const budgets: Database["public"]["Tables"]["budget_items"]["Insert"][] = categories.map(c => ({
    owner_id: owner.id, work_id: workId, category_id: ids.get(c.name)!, planned_cents: c.planned,
  }));
  const budgetResult = await owner.client.from("budget_items").insert(budgets);
  if (budgetResult.error) throw budgetResult.error;
  const items = [
    { category: "Materiais", amount: 2000000, offset: -2, paid: true, description: "Materiais iniciais" },
    { category: "Materiais", amount: 400000, offset: -1, paid: false, description: "Acabamentos a pagar" },
    { category: "Mão de obra", amount: 400000, offset: -1, paid: true, description: "Etapa de alvenaria" },
    { category: "Mão de obra", amount: 600000, offset: -1, paid: false, description: "Etapa de pintura a pagar" },
    { category: "Mão de obra", amount: 664000, offset: 0, paid: true, description: "Serviços deste mês" },
    { category: "Instalações", amount: 600000, offset: -1, paid: true, description: "Instalações hidráulicas" },
    { category: "Instalações", amount: 200000, offset: 0, paid: true, description: "Instalações elétricas" },
  ];
  for (const c of categories) expect(items.filter(e => e.category === c.name).reduce((sum, e) => sum + e.amount, 0)).toBe(c.spent);
  expect(items.reduce((sum, e) => sum + e.amount, 0)).toBe(4864000);
  expect(items.filter(e => e.paid).reduce((sum, e) => sum + e.amount, 0)).toBe(3864000);
  expect(items.filter(e => !e.paid).reduce((sum, e) => sum + e.amount, 0)).toBe(1000000);
  expect(items.filter(e => e.offset === 0).reduce((sum, e) => sum + e.amount, 0)).toBe(864000);
  const expenses: Database["public"]["Tables"]["expenses"]["Insert"][] = items.map(e => ({
    owner_id: owner.id, created_by: owner.id, work_id: workId, category_id: ids.get(e.category)!,
    amount_cents: e.amount, paid: e.paid, occurred_on: e.offset === 0 ? today : monthDate(today, e.offset),
    due_on: e.paid ? null : today, description: e.description,
    notes: "Dados fictícios para demonstração — fixture local Gate B, não é obra real.",
  }));
  const inserted = await owner.client.from("expenses").insert(expenses);
  if (inserted.error) throw inserted.error;
  return expenses;
}

async function noPageOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function assertSummary(page: Page, today: string) {
  await expect(page.getByRole("heading", { name: "Reforma da casa", exact: true })).toBeVisible();
  await expect(page.getByText("Gasto total", { exact: true })).toBeVisible();
  await expect(page.getByText(money(4864000), { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Pago " + money(3864000), { exact: true })).toBeVisible();
  await expect(page.getByText("A pagar " + money(1000000), { exact: true })).toBeVisible();
  await expect(page.getByText("Gasto neste mês", { exact: true })).toBeVisible();
  await expect(page.getByText(money(864000), { exact: true }).first()).toBeVisible();
  const table = page.getByRole("table", { name: "Previsto e gasto por categoria", exact: true });
  await expect(table).toBeVisible();
  // no celular a tabela mostra só nome, gasto e progresso; o previsto fica na tela Orçamento
  const compact = page.viewportSize()!.width < 1024;
  if ([390, 1440].includes(page.viewportSize()!.width)) {
    // Browser role locators and DOM/CSS evidence, not AT column-association proof.
    await expect(table.getByRole("columnheader")).toHaveCount(4);
    for (const heading of ["Categoria", "Previsto", "Gasto", "Progresso"]) {
      await expect(table.getByRole("columnheader", { name: heading, exact: true })).toHaveCount(1);
    }
    await expect(table.getByRole("row")).toHaveCount(compact ? 4 : 7); // header + 5 defaults + Instalações; no celular, só as três em uso
    await expect(table.getByRole("cell")).toHaveCount(compact ? 9 : 24);
    const headerStyle = await table.locator("thead").evaluate(element => {
      const style = getComputedStyle(element);
      return { display: style.display, visibility: style.visibility };
    });
    expect(headerStyle.display, "Clipped headers must remain in the browser role tree").not.toBe("none");
    expect(headerStyle.visibility).not.toBe("hidden");
  }
  for (const c of categories) {
    const row = table.getByRole("row").filter({ has: page.getByRole("cell", { name: new RegExp("^" + c.name) }) });
    // Mobile ::before data-label participates in AX names.
    // Select the actual column through its browser role + DOM label, then require
    // the full exact currency text; do not strip currency or relax the amount.
    const planned = row.getByRole("cell").and(row.locator('[data-label="Previsto"]'));
    const spent = row.getByRole("cell").and(row.locator('[data-label="Gasto"]'));
    if (compact) await expect(row.locator('[data-label="Previsto"]')).toBeHidden();
    else await expect(planned).toHaveText(money(c.planned));
    await expect(spent).toBeVisible();
    await expect(spent).toHaveText(money(c.spent));
  }
  const chart = page.getByRole("img", { name: /^Gasto por mês de / });
  await expect(chart).toBeVisible();
  await expect(chart).toHaveAttribute("aria-label", /Total R\$\s*48\.640,00/);
  await expect(chart).toHaveAttribute("aria-label", /Este mês R\$\s*8\.640,00/);
  // DOM order is newest first, despite visual row-reverse. Assert rendered geometry,
  // not inline percentages: axe/accessible tables cannot detect collapsed bars.
  const geometry = await chart.locator(".month-chart-item").evaluateAll(items => items.slice(0, 3).map(item => {
    const track = item.querySelector(".month-chart-track")!.getBoundingClientRect();
    const bar = item.querySelector(".month-chart-bar")!.getBoundingClientRect();
    return { trackHeight: track.height, trackBottom: track.bottom, barHeight: bar.height, barBottom: bar.bottom };
  }));
  expect(geometry).toHaveLength(3);
  for (const entry of geometry) {
    expect(entry.trackHeight).toBeGreaterThan(4);
    expect(entry.barHeight, "Positive fixture spending must not collapse to a 4px sliver").toBeGreaterThan(4);
    expect(Math.abs(entry.barBottom - entry.trackBottom), "Bar must be bottom anchored in its track").toBeLessThanOrEqual(2);
    expect(entry.barHeight).toBeLessThanOrEqual(entry.trackHeight + 2);
  }
  const [current, previous, earlier] = geometry;
  expect(Math.abs(previous.barHeight - earlier.barHeight), "Equal 20k months have equal bar heights").toBeLessThanOrEqual(2);
  expect(Math.abs(previous.barHeight / previous.trackHeight - 1), "Peak fills its track").toBeLessThanOrEqual(0.02);
  expect(Math.abs(current.barHeight / previous.barHeight - 0.432), "8.64k is 43.2% of the 20k peak").toBeLessThanOrEqual(0.02);
  const monthly = page.getByRole("table", { name: "Gasto por mês, últimos 12 meses", exact: true });
  await expect(monthly).toHaveCount(1); // sr-only is still exposed semantically
  for (const offset of [-2, -1, 0]) {
    const row = monthly.getByRole("row").filter({ has: page.getByRole("cell", { name: formatMonthBR(monthDate(today, offset)), exact: true }) });
    await expect(row.getByRole("cell", { name: money(offset === 0 ? 864000 : 2000000), exact: true })).toHaveCount(1);
  }
  await expect(page.getByRole("region", { name: "A pagar", exact: true })).toContainText(money(1000000));
  await noPageOverflow(page);
}

test.describe("Gate B — frontend premium, dados fictícios locais", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");
  test.skip(!["58521", "57421"].includes(localE2ETarget().port), "só roda nas stacks isoladas dos gates (mobile e navegação)");
  test.use({ serviceWorkers: "block", timezoneId: "America/Sao_Paulo" });

  test("landing then real owner summary: captures, semantics and native disclosure", async ({ page, context, baseURL }, info) => {
    test.setTimeout(180_000);
    const { appOrigin, apiOrigin } = assertIsolatedTarget(baseURL);
    const blocked: string[] = [];
    // Fail closed before landing/Auth; no external HTTP requests, including production.
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (["http:", "https:"].includes(url.protocol) && ![appOrigin, apiOrigin].includes(url.origin)) {
        blocked.push(url.origin + url.pathname);
        await route.abort("blockedbyclient");
      } else await route.continue();
    });
    const runtimeInstant = new Date().toISOString();
    const today = new Date(runtimeInstant).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    const directory = resolve(process.cwd(), ".superpowers/sdd/2026-10-12-frontend-premium/prototypes");
    const prefix = "dados-ficticios-" + today + "-" + info.project.name + "-retry" + info.retry;
    await mkdir(directory, { recursive: true });
    info.annotations.push({ type: "fixture", description: "Dados fictícios locais; runtime São Paulo " + today + "; sem relógio falso, sem prova AT." });
    const capture = async (surface: string, width: number, mode: string) => {
      await noPageOverflow(page);
      await page.evaluate(() => document.fonts.ready);
      const name = prefix + "-" + surface + "-" + width + "-" + mode;
      const path = resolve(directory, name + ".png");
      await page.screenshot({ path, fullPage: true, animations: "disabled" });
      await info.attach(name, { path, contentType: "image/png" });
      await info.attach(name + "-roles", { body: await page.locator("body").ariaSnapshot(), contentType: "text/plain" });
      if (width === 390 || width === 1440) {
        // Whole page, no rule exclusions or violation masking. Automated axe is not AT proof.
        const accessibility = await page.evaluate(async source => {
          // Same in-page injection as existing audit suites; compatible with nonce CSP.
          window.eval(source);
          const axe = (window as unknown as { axe: { run(context: Document): Promise<AxeResults> } }).axe;
          return axe.run(document);
        }, axeSource);
        await info.attach(name + "-axe", { body: JSON.stringify(accessibility, null, 2), contentType: "application/json" });
        expect(accessibility.violations, name + " axe violations").toEqual([]);
      }
    };
    let owner: LocalE2EUser | undefined;
    try {
      await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("Dados fictícios para demonstração", { exact: true })).toBeVisible();
      const figure = page.getByRole("figure", { name: /Exemplo de obra/ });
      await expect(figure).toBeVisible();
      for (const cents of [4864000, 3864000, 1000000, 864000]) await expect(figure.getByText(money(cents), { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("link", { name: "Acessar minha obra", exact: true })).toHaveAttribute("href", "/entrar");
      await expect(page.getByRole("link", { name: "Criar minha conta", exact: true })).toHaveAttribute("href", "/cadastrar");
      for (const width of [390, 1440, 320, 768, 1024]) {
        await page.setViewportSize({ width, height: width < 768 ? 844 : 1000 });
        await capture("landing", width, "light");
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
      await expect.poll(() => page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
      await capture("landing", 390, "dark-reduced-motion");
      await page.setViewportSize({ width: 1440, height: 1000 });
      await capture("landing", 1440, "dark-reduced-motion");
      await page.setViewportSize({ width: 390, height: 844 });

      owner = await createLocalE2EUser();
      await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Reforma da casa");
      const expenses = await seed(owner, workId, today);
      await page.reload(); // real server read; no prototype data or response fallback
      await waitForPrivateHydration(page);
      for (const width of [390, 1440, 320, 768, 1024]) {
        await page.setViewportSize({ width, height: width < 768 ? 844 : 1000 });
        await assertSummary(page, today);
        await capture("owner-summary", width, "light");
      }
      const tables = await page.getByRole("table").evaluateAll(elements => elements.map(table => ({
        caption: table.querySelector("caption")?.textContent,
        headers: Array.from(table.querySelectorAll("th")).map(th => ({ text: th.textContent, scope: th.getAttribute("scope"), role: th.getAttribute("role") })),
        rows: Array.from(table.querySelectorAll("tbody tr")).map(row => Array.from(row.querySelectorAll("td")).map(td => ({ text: td.textContent, label: td.getAttribute("data-label"), role: td.getAttribute("role") }))),
      })));
      for (const table of tables) expect(table.headers.every(header => header.scope === "col")).toBe(true);
      await info.attach(prefix + "-table-roles-dom-scope-not-AT-association-proof", { body: JSON.stringify(tables, null, 2), contentType: "application/json" });

      await page.setViewportSize({ width: 390, height: 844 });
      const summary = page.locator("summary").filter({ hasText: "Ajustes da obra" });
      await expect(summary).toHaveCount(1);
      const details = summary.locator("..");
      expect(await details.evaluate(element => element.tagName)).toBe("DETAILS");
      await expect(details).not.toHaveAttribute("open");
      await expect(page.getByLabel("Nome", { exact: true })).toBeHidden();
      await summary.click();
      await expect(details).toHaveAttribute("open", "");
      const name = page.getByLabel("Nome", { exact: true });
      await name.fill("Reforma da casa — rascunho fictício não salvo");
      await summary.focus();
      await summary.press("Enter");
      await expect(details).not.toHaveAttribute("open");
      await summary.press("Space");
      await expect(details).toHaveAttribute("open", "");
      await expect(name).toHaveValue("Reforma da casa — rascunho fictício não salvo");
      await name.fill("Reforma da casa"); // no mutation: only an unsaved local draft
      await summary.click();
      await expect(details).not.toHaveAttribute("open");
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
      // sem escolha salva, o tema acompanha o aparelho
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await assertSummary(page, today);
      await capture("owner-summary", 390, "dark-reduced-motion");
      await page.setViewportSize({ width: 1440, height: 1000 });
      await assertSummary(page, today);
      await capture("owner-summary", 1440, "dark-reduced-motion");
      const metadata = {
        label: "Dados fictícios para demonstração — fixture local Gate B", runtimeInstant, todaySaoPaulo: today,
        clock: "real runtime, no page.clock override", appOrigin, apiOrigin, workId, categories, expenses,
        totalsCents: { total: 4864000, paid: 3864000, pending: 1000000, currentMonth: 864000 },
        landingReference: "outubro de 2026 (display-only); owner summary uses actual runtime month",
        evidence: "Screenshots, accessible snapshots, browser table roles and DOM scope attributes; not human visual approval or AT column-association proof",
        exclusions: "Role guards/error regression cases remain in existing dedicated suites; no testimonials seeded",
      };
      const metadataPath = resolve(directory, prefix + "-fixture-meta.json");
      await writeFile(metadataPath, JSON.stringify(metadata, null, 2));
      await info.attach(prefix + "-fixture-meta", { path: metadataPath, contentType: "application/json" });
    } finally {
      try {
        if (owner) await owner.dispose(); // only this test's Auth user and cascaded local fixtures
      } finally {
        await info.attach(prefix + "-blocked-external-requests", { body: JSON.stringify(blocked), contentType: "application/json" });
        expect(blocked, "External requests must not be attempted; production is blocked").toEqual([]);
      }
    }
  });
});
