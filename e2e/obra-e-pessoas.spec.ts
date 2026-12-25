import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, secondaryContext, openMobileNavigation } from "./helpers";

const PAGES = [
  ["diario", "Diário"],
  ["cronograma", "Cronograma"],
  ["medicao", "Medição"],
  ["documentos", "Documentos"],
  ["cotacoes", "Cotações"],
  ["estoque", "Estoque"],
] as const;

test.describe("obra e pessoas (fumaça)", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("dono abre as seis páginas, movimenta o estoque; lançador só abre o diário", async ({ page, browser }) => {
    // seis páginas, um fluxo de estoque e dois usuários: com o servidor de dev frio passa dos 30 s padrão
    test.slow();
    const owner = await createLocalE2EUser();
    const launcher = await createLocalE2EUser();
    const launcherContext = await secondaryContext(browser);
    const consoleErrors: string[] = [];
    page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
    page.on("pageerror", (error) => consoleErrors.push(error.message));
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra OP ${randomUUID()}`);
      await openMobileNavigation(page);
      await expect(page.getByRole("link", { name: "Estoque", exact: true })).toHaveAttribute("href", `/obras/${workId}/estoque`);

      for (const [path, title] of PAGES) {
        await page.goto(`/obras/${workId}/${path}`);
        // exact: o nome da obra também é um título na página
        await expect(page.getByRole("heading", { name: title, level: 1, exact: true }), path).toBeVisible();
      }
      expect(consoleErrors, "erros de console nas seis páginas").toEqual([]);

      // estoque: cria o item, registra entrada e saída e confere a lista de compras
      await expect(page.getByText("Nenhum item no estoque")).toBeVisible();
      await page.getByLabel("Item", { exact: true }).fill("Cimento");
      await page.getByLabel("Unidade", { exact: true }).fill("saco");
      await page.getByLabel("Mínimo", { exact: true }).fill("10");
      await page.getByRole("button", { name: "Criar item" }).click();
      const table = page.getByRole("table", { name: "Saldo do estoque" });
      await expect(table.getByRole("cell", { name: /^Cimento/ })).toBeVisible();
      await table.locator("summary").filter({ hasText: "Registrar entrada ou saída" }).click();
      await page.getByLabel("Quantidade", { exact: true }).fill("8");
      await page.getByRole("button", { name: "Entrada de Cimento" }).click();
      await expect(table.locator('td[data-label="Saldo"]')).toHaveText("8");
      await page.getByLabel("Quantidade", { exact: true }).fill("3");
      await page.getByRole("button", { name: "Saída de Cimento" }).click();
      await expect(table.locator('td[data-label="Saldo"]')).toHaveText("5");
      await expect(table.getByText("Abaixo do mínimo", { exact: true })).toBeVisible();
      await expect(page.getByRole("list", { name: "Itens para comprar" })).toHaveText("Cimento — 5 saco");

      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.getByRole("button", { name: "Copiar lista" }).click();
      await expect(page.getByText("Lista copiada")).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Cimento — 5 saco");

      // histórico e edição do item: mínimo 3 tira o cimento da lista
      await page.locator("summary").filter({ hasText: "Movimentações recentes" }).click();
      const history = page.getByRole("table", { name: "Movimentações recentes" });
      await expect(history.locator("tbody tr")).toHaveCount(2);
      await page.getByText("Editar Cimento").click();
      await table.getByLabel("Mínimo").fill("3");
      await page.getByRole("button", { name: "Salvar item" }).click();
      await expect(page.getByText("Nada a comprar: nenhum item está abaixo do mínimo.")).toBeVisible();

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
      await expect(guest.getByRole("link", { name: "Estoque", exact: true })).toHaveCount(0);
      await guest.goto(`/obras/${workId}/diario`);
      await expect(guest.getByRole("heading", { name: "Diário", level: 1, exact: true })).toBeVisible();
      // com streaming, o notFound() vem com status 200: confere o título, não o status
      await guest.goto(`/obras/${workId}/estoque`);
      await expect(guest.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
      await expect(guest.getByText("Cimento")).toHaveCount(0);
    } finally {
      await launcherContext.close();
      await launcher.dispose();
      await owner.dispose();
    }
  });
});
