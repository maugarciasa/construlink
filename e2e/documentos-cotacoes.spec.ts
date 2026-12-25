import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, secondaryContext, openMobileNavigation } from "./helpers";

const PDF = Buffer.from("%PDF-1.4\n%%EOF");

test.describe("documentos e cotações", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("dono envia documento e lança a proposta escolhida; lançador não abre as páginas", async ({ page, browser }) => {
    // percorre várias páginas e dois usuários: com o servidor de dev frio passa dos 30 s padrão
    test.slow();
    const owner = await createLocalE2EUser();
    const launcher = await createLocalE2EUser();
    const launcherContext = await secondaryContext(browser);
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra DC ${randomUUID()}`);
      await openMobileNavigation(page);

      // goto espera a compilação da rota no servidor de dev frio; o clique no link não espera
      await expect(page.getByRole("link", { name: "Documentos", exact: true })).toHaveAttribute("href", `/obras/${workId}/documentos`);
      await expect(page.getByRole("link", { name: "Cotações", exact: true })).toHaveAttribute("href", `/obras/${workId}/cotacoes`);
      await page.goto(`/obras/${workId}/documentos`);
      await expect(page.getByRole("heading", { name: "Documentos", level: 1, exact: true })).toBeVisible();
      await expect(page.getByText("Nenhum documento ainda")).toBeVisible();
      await page.getByLabel("Tipo").selectOption("alvara");
      await page.getByLabel("Título").fill("Alvará de construção");
      await page.getByLabel("Arquivo").setInputFiles({ name: "alvara.pdf", mimeType: "application/pdf", buffer: PDF });
      await page.getByRole("button", { name: "Enviar documento" }).click();
      const documents = page.getByRole("table", { name: "Documentos da obra" });
      await expect(documents.getByRole("cell", { name: "Alvará de construção", exact: true })).toBeVisible();
      await expect(documents.getByRole("link", { name: "Abrir Alvará de construção" })).toHaveAttribute("href", /\/storage\/v1\/object\/sign\/work-files\//);

      await page.goto(`/obras/${workId}/cotacoes`);
      await expect(page.getByRole("heading", { name: "Cotações", level: 1, exact: true })).toBeVisible();
      await page.getByLabel("Item").fill("Cimento");
      await page.getByLabel("Quantidade").fill("50");
      await page.getByLabel("Unidade").fill("sacos");
      await page.getByRole("button", { name: "Criar cotação" }).click();
      await expect(page.getByRole("heading", { name: "Cimento", level: 2 })).toBeVisible();
      const newOffer = page.locator("summary").filter({ hasText: "Nova proposta" });
      for (const [supplier, total] of [["Depósito A", "1.900,00"], ["Depósito B", "1.750,00"]]) {
        // a primeira já vem aberta; depois o formulário fica recolhido
        if (!(await page.getByLabel("Fornecedor").isVisible())) await newOffer.click();
        await page.getByLabel("Fornecedor").fill(supplier);
        await page.getByLabel("Valor total (R$)").fill(total);
        await page.getByRole("button", { name: "Adicionar proposta" }).click();
        await expect(page.getByRole("cell", { name: supplier, exact: true })).toBeVisible();
      }
      const offers = page.getByRole("table", { name: "Propostas para Cimento" });
      await expect(offers.locator("tbody tr").first()).toContainText("Mais barata");
      await expect(offers.locator("tbody tr").first()).toContainText("Depósito B");
      await page.getByRole("button", { name: "Escolher proposta de Depósito B" }).click();
      await expect(offers.getByText("Escolhida")).toBeVisible();
      await page.locator("summary").filter({ hasText: "Lançar como despesa" }).click();
      await page.getByRole("button", { name: "Lançar como despesa" }).click();
      await expect(page.getByRole("link", { name: "Lançada · despesa" })).toBeVisible();

      await page.goto(`/obras/${workId}/despesas`);
      await expect(page.getByText("Cimento (50 sacos)")).toHaveCount(1);

      await page.goto(`/obras/${workId}`);
      await page.locator("summary").filter({ hasText: "Ajustes da obra" }).click();
      await page.getByLabel("Papel da pessoa").selectOption("launcher");
      await page.getByRole("button", { name: "Gerar link de convite" }).click();
      const link = page.getByLabel("Link do convite");
      await expect(link).toHaveValue(/\/convite\/[0-9a-f-]{36}$/);
      const url = await link.inputValue();

      const guest = await launcherContext.newPage();
      await guest.goto(url);
      await guest.getByLabel("E-mail").fill(launcher.email);
      await guest.getByLabel("Senha", { exact: true }).fill(launcher.password);
      await guest.getByRole("button", { name: "Entrar" }).click();
      await expect(guest).toHaveURL(new URL(url).pathname);
      await guest.getByRole("button", { name: "Aceitar convite" }).click();
      await expect(guest).toHaveURL(new RegExp(`/obras/${workId}\\?convite=aceito$`));
      await expect(guest.getByRole("link", { name: "Documentos", exact: true })).toHaveCount(0);
      await expect(guest.getByRole("link", { name: "Cotações", exact: true })).toHaveCount(0);
      // com streaming, o notFound() vem com status 200: confere o título, não o status
      for (const path of ["documentos", "cotacoes"]) {
        await guest.goto(`/obras/${workId}/${path}`);
        await expect(guest.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
      }
      await expect(guest.getByText("Alvará de construção")).toHaveCount(0);
    } finally {
      await launcherContext.close();
      await launcher.dispose();
      await owner.dispose();
    }
  });
});
