import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { deleteLocalBudgetFixtures } from "../tests/helpers/local-cleanup";

async function importFixture(page: Page, version: string, month: string, price: string, existing: boolean) {
  if (existing) await page.getByRole("combobox", { name: /^Base/ }).selectOption({ index: 1 });
  else await page.getByLabel("Nome da base").fill("Base sintética da obra");
  await page.getByLabel("Identificação da versão").fill(version);
  await page.getByLabel("Título da publicação").fill("Fixture sintética");
  await page.getByLabel("Órgão ou fonte informada").fill("Teste local");
  await page.getByLabel("Base de acesso ou licença informada").fill("Dados sintéticos criados para teste");
  await page.getByLabel("Competência").fill(month);
  await page.locator('input[name="sourceFile"]').setInputFiles({
    name: `${version}.csv`,
    mimeType: "text/csv",
    buffer: Buffer.from(`code;description;unit;unit_price\nTEST-001;Revestimento sintético;M2;${price}\n`, "utf8"),
  });
  await page.getByRole("button", { name: "Pré-visualizar" }).click();
  await expect(page.getByText("1 itens validados")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar importação" }).click();
  await expect(page.getByRole("status")).toContainText("1 itens importados");
}

test.describe("referência no orçamento", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local isolado e Auth real");

  test("vincula origem, sugere diferença na revisão e preserva o aprovado", async ({ page }) => {
    test.setTimeout(90_000);
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    try {
      await page.goto("/entrar");
      await page.getByLabel("E-mail").fill(owner.email);
      await page.getByLabel("Senha").fill(owner.password);
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.getByLabel("Nome da obra").fill(`Obra sintética ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      workId = new URL(page.url()).pathname.split("/").at(-1)!;

      await page.goto(`/obras/${workId}/referencias`);
      await importFixture(page, "fixture-aug", "2026-08", "12,34", false);
      await page.goto(`/obras/${workId}/orcamento`);
      await page.getByRole("button", { name: "Iniciar orçamento inicial" }).click();
      await page.getByLabel("Nome do item").fill("Revestimento");
      await page.getByLabel("Categoria").selectOption({ label: "Materiais" });
      await page.getByLabel("Unidade").fill("M2");
      await page.getByLabel("Quantidade").fill("2");
      await page.getByLabel("Preço unitário").fill("15,00");
      await page.getByRole("button", { name: "Adicionar ao orçamento" }).click();
      await page.locator("summary", { hasText: "Referência de custo" }).click();
      await page.getByLabel("Item da referência").selectOption({ index: 1 });
      await page.getByRole("button", { name: "Vincular referência" }).click();
      await expect(page.getByText(/origem R\$ 12,34/)).toBeVisible();
      await expect(page.getByText(/Preço do orçamento: R\$ 15,00/)).toBeVisible();
      await page.getByRole("button", { name: "Publicar orçamento" }).click();
      await expect(page.locator(".budget-current-value")).toHaveText("R$ 30,00");

      await page.goto(`/obras/${workId}/referencias`);
      await importFixture(page, "fixture-sep", "2026-09", "18,00", true);
      await page.goto(`/obras/${workId}/orcamento`);
      await expect(page.locator(".budget-current-value")).toHaveText("R$ 30,00");
      await expect(page.getByRole("button", { name: "Criar revisão", exact: true })).toBeVisible();
      await page.getByLabel("Motivo da revisão", { exact: true }).fill("Conferir nova referência");
      await page.getByRole("button", { name: "Criar revisão", exact: true }).click();
      await expect(page.locator("summary", { hasText: "Referência de custo" })).toBeVisible();
      // Opening the draft must not fire server actions per line; lookups wait for the picker to open.
      const actionsOnLoad: string[] = [];
      page.on("request", (request) => { if (request.headers()["next-action"]) actionsOnLoad.push(request.url()); });
      await page.reload({ waitUntil: "networkidle" });
      expect(actionsOnLoad).toEqual([]);
      await page.locator("summary", { hasText: "Referência de custo" }).click();
      await expect(page.getByText(/Origem anterior R\$ 12,34 · nova origem R\$ 18,00 · diferença R\$ 5,66/)).toBeVisible();
      await page.getByRole("button", { name: "Usar sugestão no rascunho" }).click();
      await expect(page.locator("[aria-label='Total do rascunho']")).toHaveText("R$ 36,00");
      await expect(page.locator(".budget-current-value")).toHaveText("R$ 30,00");
      await expect(page.getByRole("button", { name: "Publicar orçamento" })).toBeVisible();
    } finally {
      if (workId) deleteLocalBudgetFixtures([workId]);
      await owner.dispose();
    }
  });
});
