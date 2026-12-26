import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test("mobile: instalação, resumo, menu e despesa sem perder campos opcionais", async ({ page }) => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local");
  const owner = await createLocalE2EUser();
  try {
    mkdirSync(".superpowers/design-corrections", { recursive: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, owner.email, owner.password);
    const id = await createWork(page, "Correções de design");
    const added = await owner.client.from("categories").insert({ owner_id: owner.id, work_id: id, kind: "other", name: "Serviços complementares", position: 5 });
    expect(added.error).toBeNull();
    // obra sem despesas: o próximo passo no lugar de telas de zeros
    await page.reload();
    await expect(page.getByRole("link", { name: "Lançar primeira despesa" })).toBeVisible();
    await expect(page.locator(".summary-categories")).toHaveCount(0);
    const category = await owner.client.from("categories").select("id").eq("work_id", id).eq("name", "Serviços complementares").single();
    const paid = await owner.client.from("expenses").insert({ owner_id: owner.id, work_id: id, category_id: category.data!.id, occurred_on: new Date().toISOString().slice(0, 10), amount_cents: 150_000, description: "Frete", paid: true });
    expect(paid.error).toBeNull();
    await page.reload();
    await expect(page.getByRole("region", { name: "A pagar" })).toBeVisible();
    const emptyHeight = (await page.getByRole("region", { name: "A pagar" }).boundingBox())!.height;
    expect(emptyHeight).toBeLessThan(65);
    // no celular só entram as categorias com previsto ou gasto
    const rows = page.locator(".summary-categories tbody tr").filter({ visible: true });
    expect(await rows.count()).toBe(1);
    const rowHeights: number[] = [];
    for (const row of await rows.all()) {
      const height = (await row.boundingBox())!.height;
      rowHeights.push(height);
      expect(height).toBeLessThan(110);
    }
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; localStorage.setItem("construlink-theme", value); }, theme);
      await page.screenshot({ animations: "disabled", path: `.superpowers/design-corrections/summary-mobile-${theme}.png`, caret: "initial", fullPage: true });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect(page.getByRole("navigation", { name: "Navegação da obra" }).getByRole("link")).toHaveCount(15);
    await page.screenshot({ animations: "disabled", path: ".superpowers/design-corrections/summary-desktop-dark.png", caret: "initial", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Mais seções" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("link", { name: "Resumo", exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("link", { name: "Despesas", exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("link", { name: "Orçamento", exact: true })).toHaveCount(0);
    await page.screenshot({ animations: "disabled", caret: "initial", path: ".superpowers/design-corrections/menu-mobile-dark.png" });
    await page.keyboard.press("Escape");
    await page.goto(`/obras/${id}/despesas/nova`);
    await expect(page.getByLabel("Valor (R$)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Gravar áudio" })).toBeVisible();
    const saveY = await page.getByRole("button", { name: "Salvar despesa", exact: true }).evaluate((node) => node.getBoundingClientRect().top + window.scrollY);
    expect(saveY).toBeLessThan(1100);
    await page.screenshot({ animations: "disabled", path: ".superpowers/design-corrections/expense-mobile-dark.png", caret: "initial", fullPage: true });
    await page.getByLabel("Valor (R$)").fill("12,34");
    await page.getByLabel("Descrição", { exact: true }).fill("Despesa compacta");
    const optional = page.locator("summary", { hasText: "Fornecedor e observação" });
    await optional.click();
    await page.getByLabel("Fornecedor ou profissional").fill("Fornecedor preservado");
    await page.getByLabel("Observação", { exact: true }).fill("Observação preservada");
    await optional.click();
    await page.getByRole("button", { name: "Salvar despesa", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/obras/${id}/despesas$`));
    const { data, error } = await owner.client.from("expenses").select("counterparty,notes").eq("work_id", id).eq("description", "Despesa compacta").single();
    expect(error).toBeNull();
    expect(data).toMatchObject({ counterparty: "Fornecedor preservado", notes: "Observação preservada" });
    await page.goto(`/obras/${id}/orcamento`);
    await expect(page.getByLabel(/Valor previsto de/).first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => {
      const event = new Event("beforeinstallprompt", { cancelable: true });
      Object.assign(event, { prompt: async () => undefined, userChoice: Promise.resolve({ outcome: "dismissed" }) });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    })).toBe(true);
    await expect(page.getByRole("button", { name: "Instalar app", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Agora não", exact: true })).toBeVisible();
    const field = page.getByLabel(/Valor previsto de/).last();
    await field.evaluate((node) => {
      const target = window.innerHeight - 100;
      window.scrollBy({ top: node.getBoundingClientRect().top - target, behavior: "instant" });
    });
    await expect.poll(() => field.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return document.elementFromPoint(rect.right - 20, rect.top + rect.height / 2) === node;
    })).toBe(true);
    await page.getByRole("button", { name: "Agora não", exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ animations: "disabled", caret: "initial", path: ".superpowers/design-corrections/install-mobile-dark.png" });
    writeFileSync(".superpowers/design-corrections/metrics.json", JSON.stringify({ viewport: "390x844", emptyPayablesHeight: emptyHeight, categoryRowHeights: rowHeights, expenseSaveY: saveY, budgetHitTest: true }, null, 2));
    await page.getByRole("button", { name: "Agora não", exact: true }).click();
    await expect(page.getByRole("button", { name: "Instalar app", exact: true })).toHaveCount(0);
  } finally {
    await owner.dispose();
  }
});
