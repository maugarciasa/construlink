import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";

type CountResult = { count: number | null; error: { message?: string } | null };
type AssistantReadClient = {
  from(table: "assistant_requests"): {
    select(columns: "id", options: { count: "exact"; head: true }): {
      eq(column: "work_id", value: string): Promise<CountResult>;
    };
  };
};

test.describe("assistente de rascunho", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");

  test("não mostra entrada nem cria uso quando provedor e orçamento não estão configurados", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    const providerRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).hostname === "api.openai.com") providerRequests.push(request.url());
    });

    try {
      await page.goto("/entrar");
      await page.getByLabel("E-mail").fill(owner.email);
      await page.getByLabel("Senha").fill(owner.password);
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.getByLabel("Nome da obra").fill(`Obra IA offline ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Obra IA offline/ })).toBeVisible();
      workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);

      await page.goto(`/obras/${workId}`);
      await expect(page.getByRole("heading", { name: /Obra IA offline/ })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Rascunho assistido por IA" })).toHaveCount(0);
      await expect(page.getByLabel("O que deseja organizar?")).toHaveCount(0);
      await expect(page.getByRole("checkbox", { name: /Concordo em enviar/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Gerar rascunho" })).toHaveCount(0);

      const usage = await (owner.client as unknown as AssistantReadClient).from("assistant_requests")
        .select("id", { count: "exact", head: true }).eq("work_id", workId!);
      expect(usage.error).toBeNull();
      expect(usage.count).toBe(0);
      expect(providerRequests).toEqual([]);
    } finally {
      await owner.dispose();
    }
  });
});
