import { expect, test } from "@playwright/test";
import { deleteLocalFinancialFixtures } from "../tests/helpers/local-cleanup";
import { createLocalE2EUser } from "./local-supabase";

test.describe("arquivar e excluir obra", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");

  test("exclui obra vazia, recusa obra com histórico e arquiva e reativa", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let historyId: string | null = null;
    try {
      await page.goto("/entrar");
      await page.getByLabel("E-mail").fill(owner.email);
      await page.getByLabel("Senha").fill(owner.password);
      await page.getByRole("button", { name: "Entrar" }).click();
      await expect(page).toHaveURL(/\/obras/);

      async function createWork(name: string) {
        await page.goto("/obras/nova");
        await page.getByLabel("Nome da obra").fill(name);
        await page.getByRole("button", { name: "Criar obra" }).click();
        await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
        return new URL(page.url()).pathname.split("/").at(-1)!;
      }

      const emptyId = await createWork("Obra efêmera");
      await page.goto(`/configuracoes?workId=${emptyId}`);
      const deleteButton = page.getByRole("button", { name: "Excluir obra" });
      await expect(deleteButton).toBeDisabled();
      await page.getByLabel(/Para confirmar, digite/).fill("Obra efêmera");
      await deleteButton.click();
      await expect(page).toHaveURL(/\/obras$/);
      expect((await owner.client.from("works").select("id").eq("id", emptyId)).data).toEqual([]);

      historyId = await createWork("Obra com histórico");
      const record = await owner.client.from("counterparties").insert({ work_id: historyId, name: "Fornecedor" });
      expect(record.error).toBeNull();
      await page.goto(`/configuracoes?workId=${historyId}`);
      await page.getByLabel(/Para confirmar, digite/).fill("Obra com histórico");
      await page.getByRole("button", { name: "Excluir obra" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "já tem registros" })).toBeVisible();
      expect((await owner.client.from("works").select("id").eq("id", historyId)).data).toHaveLength(1);

      await page.getByRole("button", { name: "Arquivar obra" }).click();
      await expect(page).toHaveURL(/\/obras$/);
      await expect(page.getByRole("heading", { name: "Obra com histórico", exact: true })).toHaveCount(0);
      await page.getByText(/Obras arquivadas \(1\)/).click();
      await page.getByRole("button", { name: "Reativar" }).click();
      await expect(page.getByRole("heading", { name: "Obra com histórico", exact: true })).toBeVisible();
    } finally {
      if (historyId) deleteLocalFinancialFixtures([historyId]);
      await owner.dispose();
    }
  });
});
