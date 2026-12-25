import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, secondaryContext } from "./helpers";

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("compartilhar obra", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");
  test.use({ viewport: { width: 375, height: 812 } });

  test("dono gera link; convidado entra pelo link e vê a obra só para leitura", async ({ page, browser }) => {
    const owner = await createLocalE2EUser();
    const viewer = await createLocalE2EUser();
    const viewerContext = await secondaryContext(browser, { viewport: { width: 375, height: 812 } });
    try {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await signIn(page, owner.email, owner.password);
      const name = `Obra Compartilhada ${randomUUID()}`;
      const workId = await createWork(page, name);
      const category = await owner.client.from("categories").select("id").eq("work_id", workId).limit(1).single();
      if (category.error) throw category.error;
      const expense = await owner.client.from("expenses").insert({
        owner_id: owner.id, work_id: workId, category_id: category.data.id, amount_cents: 15000, description: "Tijolo", paid: false, due_on: "2099-01-01",
      });
      if (expense.error) throw expense.error;

      await page.locator("summary").filter({ hasText: "Ajustes da obra" }).click();
      await expect(page.getByLabel("E-mail da pessoa (opcional)")).toBeVisible();
      await page.getByRole("button", { name: "Gerar link de convite" }).click();
      const link = page.getByLabel("Link do convite");
      await expect(link).toHaveValue(/\/convite\/[0-9a-f-]{36}$/);
      const url = await link.inputValue();
      await page.getByRole("button", { name: "Copiar link" }).click();
      await expect(page.getByText("Link copiado")).toBeVisible();
      await expectNoHorizontalOverflow(page);

      const guest = await viewerContext.newPage();
      await guest.goto(url);
      await expect(guest).toHaveURL(/\/entrar\?next=%2Fconvite%2F/);
      await expect(guest.getByText("Você recebeu um convite para ver uma obra")).toBeVisible();
      await guest.getByLabel("E-mail").fill(viewer.email);
      await guest.getByLabel("Senha", { exact: true }).fill(viewer.password);
      await guest.getByRole("button", { name: "Entrar" }).click();
      await expect(guest).toHaveURL(new URL(url).pathname);

      await guest.getByRole("button", { name: "Aceitar convite" }).click();
      await expect(guest).toHaveURL(new RegExp(`/obras/${workId}\\?convite=aceito$`));
      await expect(guest.getByRole("status").filter({ hasText: "Convite aceito" })).toBeVisible();
      await expect(guest.getByRole("heading", { name })).toBeVisible();
      await expect(guest.getByText("Compartilhada · somente leitura")).toBeVisible();
      await expect(guest.getByRole("link", { name: "Nova despesa" })).toHaveCount(0);
      await expect(guest.getByRole("heading", { name: "Ajustes da obra" })).toHaveCount(0);
      await expectNoHorizontalOverflow(guest);

      await guest.goto(`/obras/${workId}/despesas`);
      await expect(guest.getByRole("link", { name: "Tijolo" })).toBeVisible();
      await expect(guest.getByRole("link", { name: "Nova despesa" })).toHaveCount(0);
      await expect(guest.getByRole("button", { name: /Marcar como paga/ })).toHaveCount(0);
      await expectNoHorizontalOverflow(guest);

      await guest.getByRole("link", { name: "Tijolo" }).click();
      await expect(guest.getByText("Somente leitura.")).toBeVisible();
      await expect(guest.getByRole("button", { name: /Salvar|Excluir/ })).toHaveCount(0);

      await guest.goto(`/obras/${workId}/despesas/nova`);
      await expect(guest).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));

      await guest.goto(`/obras/${workId}/orcamento`);
      await expect(guest.getByRole("textbox")).toHaveCount(0);

      await guest.goto("/obras");
      await expect(guest.getByText("Compartilhada", { exact: true })).toBeVisible();

      // o mesmo link não vale de novo
      await guest.goto(url);
      await guest.getByRole("button", { name: "Aceitar convite" }).click();
      await expect(guest.locator("#accept-invite-error")).toContainText("já foi usado");

      await page.reload();
      await page.locator("summary").filter({ hasText: "Ajustes da obra" }).click();
      await expect(page.getByText("Pessoa 1", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Remover acesso de Pessoa 1" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Remover acesso" }).click();
      await expect(page.getByText("Ninguém além de você.")).toBeVisible();

      // com loading.tsx a resposta é streamed (status 200); o notFound() aparece no conteúdo
      await guest.goto(`/obras/${workId}`);
      await expect(guest.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
      await expect(guest.getByRole("heading", { name })).toHaveCount(0);
    } finally {
      await viewerContext.close();
      await viewer.dispose();
      await owner.dispose();
    }
  });
});
