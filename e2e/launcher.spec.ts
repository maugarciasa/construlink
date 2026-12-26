import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, secondaryContext } from "./helpers";

test.describe("papel lançador", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("dono convida como lançador; convidado lança despesa e não alcança orçamento nem relatórios", async ({ page, browser }) => {
    // dois contextos e sete páginas; no dev server o fluxo fica perto dos 30 s padrão
    test.slow();
    const owner = await createLocalE2EUser();
    const launcher = await createLocalE2EUser();
    const launcherContext = await secondaryContext(browser);
    try {
      await signIn(page, owner.email, owner.password);
      const name = `Obra Lançador ${randomUUID()}`;
      const workId = await createWork(page, name);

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

      await expect(guest.getByRole("heading", { name })).toBeVisible();
      await expect(guest.getByText("Você lança despesas nesta obra")).toBeVisible();
      await expect(guest.getByRole("link", { name: "Despesas", exact: true })).toBeVisible();
      for (const label of ["Orçamento", "Profissionais", "Notas", "Relatórios", "Assistente", "Categorias"]) {
        await expect(guest.getByRole("link", { name: label, exact: true })).toHaveCount(0);
      }

      await expect(guest.getByText("Gasto total")).toHaveCount(0);
      await expect(guest.getByText("somente leitura")).toHaveCount(0);
      await expect(guest.getByRole("heading", { name: "Ajustes da obra" })).toHaveCount(0);
      await expect(guest.getByRole("status").filter({ hasText: "Convite aceito" })).toBeVisible();

      await guest.getByRole("link", { name: "Nova despesa" }).first().click();
      await expect(guest.getByText("Já paguei")).toHaveCount(0);
      await guest.getByLabel("Valor (R$)").fill("321,00");
      await guest.getByLabel("Descrição").fill("Areia lançada");
      await guest.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(guest).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await expect(guest.getByRole("link", { name: "Areia lançada" })).toBeVisible();

      // A home do lançador mantém apenas os seus lançamentos, mesmo com despesas do dono.
      const category = await owner.client.from("categories").select("id").eq("work_id", workId).limit(1).single();
      if (category.error) throw category.error;
      const expense = await owner.client.from("expenses").insert({ owner_id: owner.id, work_id: workId, category_id: category.data.id, amount_cents: 123, description: "Exclusiva do dono" });
      if (expense.error) throw expense.error;
      await guest.goto(`/obras/${workId}`);
      await expect(guest.getByRole("link", { name: "Areia lançada" })).toBeVisible();
      await expect(guest.getByText("Exclusiva do dono")).toHaveCount(0);
      const archived = await owner.client.from("works").update({ status: "archived" }).eq("id", workId);
      if (archived.error) throw archived.error;
      await guest.reload();
      await expect(guest.getByRole("link", { name: "Nova despesa", exact: true })).toHaveCount(0);
      const active = await owner.client.from("works").update({ status: "active" }).eq("id", workId);
      if (active.error) throw active.error;
      await guest.goto(`/obras/${workId}/despesas`);

      await expect(guest.getByText(/Total:/)).toHaveCount(0);
      await guest.goto("/obras");
      await expect(guest.getByRole("heading", { name })).toBeVisible();
      await expect(guest.getByText("Gasto total")).toHaveCount(0);
      await guest.goto(`/obras/${workId}/despesas`);

      // editar a própria despesa vale; excluir fica com o dono
      await guest.getByRole("link", { name: "Areia lançada" }).click();
      await guest.getByRole("link", { name: "Editar", exact: true }).click();
      await expect(guest.getByRole("heading", { name: "Editar despesa" })).toBeVisible();
      await expect(guest.getByRole("button", { name: "Excluir despesa" })).toHaveCount(0);

      // com loading.tsx a resposta é streamed (status 200); o notFound() aparece no conteúdo
      for (const section of ["orcamento", "profissionais", "relatorios", "notas", "assistente", "categorias"]) {
        await guest.goto(`/obras/${workId}/${section}`);
        await expect(guest.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
      }
      const exported = await guest.request.get(`/api/obras/${workId}/export?format=xlsx`);
      expect(exported.status()).toBe(404);
    } finally {
      await launcherContext.close();
      await launcher.dispose();
      await owner.dispose();
    }
  });
});
