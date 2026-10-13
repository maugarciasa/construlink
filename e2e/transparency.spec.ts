import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, secondaryContext } from "./helpers";

test.describe("link público de transparência", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("dono cria o link, visitante sem sessão vê o resumo, desligar vira 404", async ({ page, browser }) => {
    const owner = await createLocalE2EUser();
    const visitor = await secondaryContext(browser);
    try {
      await signIn(page, owner.email, owner.password);
      const name = `Obra Publica ${randomUUID()}`;
      const workId = await createWork(page, name);
      const category = await owner.client.from("categories").select("id").eq("work_id", workId).limit(1).single();
      if (category.error) throw category.error;
      const marker = `SEGREDO-${randomUUID()}`;
      const expense = await owner.client.from("expenses").insert({
        owner_id: owner.id, work_id: workId, category_id: category.data.id, amount_cents: 15000, description: marker, paid: false, due_on: "2099-01-01",
      });
      if (expense.error) throw expense.error;
      const diary = await owner.client.from("work_diary_entries").insert({
        owner_id: owner.id, work_id: workId, entry_on: "2026-10-05", note: marker, progress_pct: 40,
      });
      if (diary.error) throw diary.error;

      await page.reload();
      await page.locator("summary").filter({ hasText: "Ajustes da obra" }).click();
      await expect(page.getByText("Quem tiver o link vê o resumo sem entrar na conta.")).toBeVisible();
      await expect(page.getByText("Desligue o link quando não precisar mais.")).toBeVisible();
      await page.getByLabel("Título do link").fill("Família");
      await page.getByRole("button", { name: "Criar link público" }).click();
      const field = page.getByLabel("Link para compartilhar");
      await expect(field).toHaveValue(/\/transparencia\/[0-9a-f-]{36}$/);
      const url = await field.inputValue();
      const path = new URL(url).pathname;

      const guest = await visitor.newPage();
      const response = await guest.goto(path);
      expect(response?.status()).toBe(200);
      await expect(guest).toHaveTitle(/^Acompanhamento da obra/);
      await expect(guest).not.toHaveTitle(new RegExp(name));
      await expect(guest.getByRole("heading", { name: "Família" })).toBeVisible();
      await expect(guest.getByText(name)).toBeVisible();
      await expect(guest.getByText("Gasto total")).toBeVisible();
      await expect(guest.getByText("Andamento da obra: 40% (atualizado em 05/10/2026)")).toBeVisible();
      await expect(guest.getByText(marker)).toHaveCount(0);
      await expect(guest.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
      await expect(guest.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");

      const unknown = await guest.goto("/transparencia/00000000-0000-4000-8000-000000000000");
      await expect(guest.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
      const unknownStatus = unknown?.status();

      await page.getByRole("button", { name: "Desligar link Família" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Desligar link" }).click();
      await expect(page.getByRole("heading", { name: "Links ativos" })).toHaveCount(0);

      const revoked = await guest.goto(path);
      await expect(guest.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
      await expect(guest.getByText(name)).toHaveCount(0);
      expect(revoked?.status()).toBe(unknownStatus);
    } finally {
      await visitor.close();
      await owner.dispose();
    }
  });
});
