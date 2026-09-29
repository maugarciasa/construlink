import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { deleteLocalBudgetFixtures } from "../tests/helpers/local-cleanup";

async function signIn(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

async function createWork(page: import("@playwright/test").Page, name: string) {
  await page.getByLabel("Nome da obra").fill(name);
  await page.getByRole("button", { name: "Criar obra" }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

test.describe("orçamento versionado", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");

  test("mantém ausência distinta de zero e preserva baseline após revisão", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      workId = await createWork(page, "Obra do orçamento");
      await page.getByRole("link", { name: "Ver orçamento", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Orçamento", exact: true })).toBeVisible();
      await expect(page.getByText("Não definido", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Iniciar orçamento inicial" }).click();

      await page.getByLabel("Nome do item").fill("Revestimento");
      await page.getByLabel("Tipo do item").selectOption("material");
      await page.getByLabel("Categoria").selectOption({ label: "Materiais" });
      await page.getByLabel("Unidade").fill("m²");
      await page.getByLabel("Quantidade").fill("0,5");
      await page.getByLabel("Preço unitário").fill("0,015");
      await page.getByRole("button", { name: "Adicionar ao orçamento" }).click();
      await expect(page.locator("[aria-label='Total do rascunho']")).toHaveText("R$ 0,01");
      await page.getByRole("button", { name: "Publicar orçamento" }).click();
      await expect(page.locator(".budget-current-value")).toHaveText("R$ 0,01");

      const archivedCategory = await owner.client.from("categories")
        .select("id")
        .eq("work_id", workId)
        .eq("name", "Materiais")
        .single();
      expect(archivedCategory.error).toBeNull();
      expect(archivedCategory.data).not.toBeNull();
      const categoryId = archivedCategory.data!.id;
      const archive = await owner.client.from("categories")
        .update({ archived_at: new Date().toISOString() })
        .eq("id", categoryId);
      expect(archive.error).toBeNull();

      const budgetRevision = page.locator(".budget-start-form");
      await budgetRevision.getByLabel("Motivo da revisão", { exact: true }).fill("Ajuste de quantidade");
      await budgetRevision.getByRole("button", { name: "Criar revisão", exact: true }).click();
      await expect(page.getByLabel("Categoria — Revestimento")).toHaveValue(categoryId);
      await page.getByLabel("Quantidade — Revestimento").fill("2");
      await page.getByLabel("Preço unitário — Revestimento").fill("0,025");
      await page.getByRole("button", { name: "Salvar item" }).last().click();
      await expect(page.locator("[aria-label='Total do rascunho']")).toHaveText("R$ 0,05");
      await page.getByRole("button", { name: "Publicar orçamento" }).click();

      const history = page.locator(".budget-history-row");
      await expect(history.filter({ hasText: "Ajuste de quantidade" }).getByText("R$ 0,05", { exact: true })).toBeVisible();
      await expect(history.filter({ hasText: "Orçamento inicial" }).getByText("R$ 0,01", { exact: true })).toBeVisible();
      await expect(page.locator(".budget-current-value")).toHaveText("R$ 0,05");
      const snapshot = await owner.client.rpc("budget_snapshot", { p_work_id: workId });
      expect(snapshot.error).toBeNull();
      expect((snapshot.data as { lines: Array<{ category_id: string }> }).lines[0].category_id).toBe(categoryId);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);
    } finally {
      if (workId) deleteLocalBudgetFixtures([workId]);
      await owner.dispose();
    }
  });
});
