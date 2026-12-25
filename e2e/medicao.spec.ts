import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, secondaryContext, navigateSection } from "./helpers";

test.describe("medição por profissional", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("dono mede e libera o pagamento uma vez; lançador não abre a medição", async ({ page, browser }) => {
    // percorre cinco páginas e dois usuários: com o servidor de dev frio passa dos 30 s padrão
    test.slow();
    const owner = await createLocalE2EUser();
    const launcher = await createLocalE2EUser();
    const launcherContext = await secondaryContext(browser);
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra Medição ${randomUUID()}`);

      await navigateSection(page, "Medição");
      await expect(page.getByRole("heading", { name: "Medição", level: 1 })).toBeVisible();
      await expect(page.getByText("Nenhum combinado ainda")).toBeVisible();
      await page.getByRole("link", { name: "Ir para Profissionais" }).click();
      await expect(page.getByRole("heading", { name: "Profissionais", level: 1 })).toBeVisible();
      await page.getByLabel("Profissional", { exact: true }).fill("Zé Pedreiro");
      await page.getByLabel("Valor combinado (R$)").fill("9.000,00");
      await page.getByRole("button", { name: "Salvar combinado" }).click();
      await expect(page.getByText("Combinado salvo")).toBeVisible();

      await page.goto(`/obras/${workId}/medicao`);
      await expect(page.getByRole("heading", { name: "Zé Pedreiro" })).toBeVisible();
      await page.getByLabel("Andamento acumulado (%)").fill("30");
      await page.getByRole("button", { name: "Registrar medição" }).click();
      const table = page.getByRole("table", { name: "Medições de Zé Pedreiro" });
      await expect(table.getByText(/2\.700,00/)).toBeVisible();

      await table.locator("summary").filter({ hasText: "Liberar pagamento" }).click();
      await page.getByRole("button", { name: "Liberar pagamento" }).dblclick();
      await expect(page.getByRole("link", { name: "Liberada · despesa" })).toBeVisible();
      await expect(page.getByText("Liberado: 30%")).toBeVisible();

      await page.goto(`/obras/${workId}/despesas`);
      await expect(page.getByText("Medição 30% · Zé Pedreiro")).toHaveCount(1);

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
      await expect(guest.getByRole("link", { name: "Medição", exact: true })).toHaveCount(0);
      // com streaming, o notFound() vem com status 200
      await guest.goto(`/obras/${workId}/medicao`);
      await expect(guest.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
      await expect(guest.getByText("Zé Pedreiro")).toHaveCount(0);
    } finally {
      await launcherContext.close();
      await launcher.dispose();
      await owner.dispose();
    }
  });
});
