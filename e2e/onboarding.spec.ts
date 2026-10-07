import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";

async function signIn(page: import("@playwright/test").Page, email: string, password: string) {
  if (!page.url().includes("/entrar")) {
    await page.goto("/entrar");
  } else {
    await page.waitForLoadState("domcontentloaded");
  }
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

async function createWork(page: import("@playwright/test").Page, name: string) {
  await expect(page.getByRole("heading", { name: /Cadastrar Nova Obra|Sua primeira obra/ })).toBeVisible();
  await page.getByLabel("Nome da obra").fill(name);
  await page.getByRole("button", { name: "Criar obra" }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

async function findRecoveryLink(email: string): Promise<string> {
  const mailUrl = process.env.CONSTRULINK_E2E_MAIL_URL;
  if (!mailUrl) throw new Error("Local mail capture is not configured for authenticated E2E.");
  const endAt = Date.now() + 15_000;
  while (Date.now() < endAt) {
    const listResponse = await fetch(`${mailUrl}/api/v1/messages?limit=50`);
    if (!listResponse.ok) throw new Error("Could not read the local email capture service.");
    const list = await listResponse.json() as { messages?: Array<Record<string, unknown>> };
    for (const message of list.messages ?? []) {
      const recipients = JSON.stringify(message.To ?? message.to ?? "").toLowerCase();
      const id = String(message.ID ?? message.id ?? "");
      if (!id || !recipients.includes(email.toLowerCase())) continue;
      const detailResponse = await fetch(`${mailUrl}/api/v1/message/${encodeURIComponent(id)}`);
      if (!detailResponse.ok) continue;
      const detail = await detailResponse.json() as Record<string, unknown>;
      const body = JSON.stringify(detail).replaceAll("&amp;", "&").replaceAll("&#x3D;", "=");
      const href = body.match(/https?:\/\/[^\s"'<>]*\/auth\/v1\/verify[^\s"'<>]*/i)?.[0];
      if (href) return href;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Password recovery email was not captured by local Mailpit.");
}

test.describe("autenticação e primeira obra", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");

  test("protege rotas privadas e preserva a primeira obra após recarregar", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await page.goto("/obras");
      await expect(page).toHaveURL(/\/entrar(?:\?|$)/);

      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Obra de teste");

      await page.reload();
      await expect(page.getByRole("heading", { name: "Obra de teste", exact: true })).toBeVisible();

      const ownWork = await owner.client.from("works").select("characteristics").eq("id", workId).single();
      expect(ownWork.error).toBeNull();
      expect(ownWork.data).not.toBeNull();
      expect(ownWork.data!.characteristics).toMatchObject({
        buildingType: "Residência térrea",
        lot: { widthM: 10, lengthM: 25 },
        features: { pool: false, twoCarGarage: true },
      });
      for (const table of ["stages", "categories", "environments"] as const) {
        const rows = await owner.client.from(table).select("id").eq("work_id", workId);
        expect(rows.error).toBeNull();
        expect(rows.data?.length).toBeGreaterThan(0);
      }

      await page.locator(".app-sidebar").getByRole("link", { name: /Configura/ }).click();
      await expect(page.getByRole("heading", { name: "Configurações da Obra" })).toBeVisible();
      await page.getByLabel("Largura do terreno (m)").fill("12");
      await page.getByRole("button", { name: "Salvar alterações" }).click();
      await expect.poll(async () => {
        const persisted = await owner.client.from("works").select("version").eq("id", workId).single();
        return persisted.data?.version;
      }).toBe(2);

      const updated = await owner.client.from("works").select("characteristics, version").eq("id", workId).single();
      expect(updated.error).toBeNull();
      expect(updated.data).not.toBeNull();
      expect(updated.data!.characteristics).toMatchObject({ lot: { widthM: 12, lengthM: 25 } });
      expect(updated.data!.version).toBe(2);

      const [initialStages, initialCategories] = await Promise.all([
        owner.client.from("stages").select("id", { count: "exact" }).eq("work_id", workId).order("sort_order").limit(1).single(),
        owner.client.from("categories").select("id", { count: "exact" }).eq("work_id", workId).order("sort_order").limit(1).single(),
      ]);
      expect(initialStages.error).toBeNull();
      expect(initialCategories.error).toBeNull();
      if (!initialStages.data || !initialCategories.data) {
        throw new Error("Initial suggested stage and category fixtures were not found.");
      }

      const stagesSection = page.locator(".ui-card").filter({ has: page.getByRole("heading", { name: "Etapas" }) }).last();
      const firstStageForm = stagesSection.locator("form").nth(1);
      await firstStageForm.getByLabel("Nome", { exact: true }).fill("Preparação personalizada");
      await firstStageForm.getByRole("button", { name: "Salvar" }).click();
      await expect.poll(async () => {
        const row = await owner.client.from("stages").select("name").eq("id", initialStages.data.id).single();
        return row.data?.name;
      }).toBe("Preparação personalizada");

      const categoriesSection = page.locator(".ui-card").filter({ has: page.getByRole("heading", { name: "Categorias" }) }).last();
      const firstCategoryForm = categoriesSection.locator("form").nth(1);
      await firstCategoryForm.getByLabel("Nome", { exact: true }).fill("Materiais personalizados");
      await firstCategoryForm.getByRole("button", { name: "Salvar" }).click();
      await expect.poll(async () => {
        const row = await owner.client.from("categories").select("name").eq("id", initialCategories.data.id).single();
        return row.data?.name;
      }).toBe("Materiais personalizados");

      await page.getByRole("button", { name: "Conferir itens sugeridos" }).click();
      await expect(page.getByRole("status")).toContainText("alterações existentes foram preservadas");
      const [stageAfterRetry, categoryAfterRetry] = await Promise.all([
        owner.client.from("stages").select("id", { count: "exact" }).eq("work_id", workId).order("sort_order").limit(1).single(),
        owner.client.from("categories").select("id", { count: "exact" }).eq("work_id", workId).order("sort_order").limit(1).single(),
      ]);
      expect(stageAfterRetry.count).toBe(initialStages.count);
      expect(categoryAfterRetry.count).toBe(initialCategories.count);
      const [preservedStage, preservedCategory] = await Promise.all([
        owner.client.from("stages").select("name").eq("id", initialStages.data.id).single(),
        owner.client.from("categories").select("name").eq("id", initialCategories.data.id).single(),
      ]);
      expect(preservedStage.data?.name).toBe("Preparação personalizada");
      expect(preservedCategory.data?.name).toBe("Materiais personalizados");

      const stageForm = page.locator("form").filter({ has: page.getByLabel("Adicionar etapa") });
      await stageForm.getByLabel("Adicionar etapa").fill("Etapa adicional");
      await stageForm.getByRole("button", { name: "Adicionar" }).click();
      await expect(stagesSection.getByLabel("Nome", { exact: true }).last()).toHaveValue("Etapa adicional");
    } finally {
      await owner.dispose();
    }
  });

  test("não reaproveita dados após trocar de usuário e respeita isolamento do Data API", async ({ page }) => {
    const ownerA = await createLocalE2EUser();
    const ownerB = await createLocalE2EUser();
    try {
      await signIn(page, ownerA.email, ownerA.password);
      const workA = await createWork(page, "Obra privada A");
      await page.getByRole("button", { name: "Sair" }).click();
      await expect(page).toHaveURL(/\/entrar(?:\?|$)/);

      await signIn(page, ownerB.email, ownerB.password);
      await expect(page.getByRole("heading", { name: /Cadastrar Nova Obra|Sua primeira obra/ })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Obra privada A" })).toHaveCount(0);

      const foreignRead = await ownerB.client.from("works").select("id").eq("id", workA);
      expect(foreignRead.error).toBeNull();
      expect(foreignRead.data).toEqual([]);
      const foreignWrite = await ownerB.client.from("stages").insert({ work_id: workA, name: "Tentativa cruzada" });
      expect(foreignWrite.error?.code).toBe("42501");

      const workB = await createWork(page, "Obra privada B");
      const ownWork = await ownerB.client.from("works").select("id").eq("id", workB).single();
      expect(ownWork.error).toBeNull();
      const sessionCookie = (await page.context().cookies()).find(({ name }) => name.endsWith("-auth-token"));
      if (!sessionCookie) throw new Error("Authenticated browser session cookie was not created.");
      await page.context().addCookies([{
        name: sessionCookie.name,
        value: sessionCookie.value,
        url: new URL(page.url()).origin,
        expires: Math.floor(Date.now() / 1000) - 1,
      }]);
      await page.goto(`/obras/${workB}`);
      await expect(page).toHaveURL(/\/entrar(?:\?|$)/);
      await expect(page.getByRole("heading", { name: "Obra privada B" })).toHaveCount(0);
    } finally {
      await ownerA.dispose();
      await ownerB.dispose();
    }
  });

  test("recupera senha por link capturado no e-mail local", async ({ page }) => {
    const owner = await createLocalE2EUser();
    const newPassword = "Senha de teste forte 2026!";
    try {
      await page.goto("/recuperar-senha");
      await page.getByLabel("E-mail").fill(owner.email);
      await page.getByRole("button", { name: /Enviar/ }).click();
      await expect(page.getByRole("status")).toContainText("Se o e-mail estiver cadastrado");
      const recoveryLink = await findRecoveryLink(owner.email);
      await page.goto(recoveryLink);
      await expect(page).toHaveURL(/\/atualizar-senha$/);
      await expect(page.getByRole("heading", { name: "Criar nova senha" })).toBeVisible();
      await page.getByLabel(/Nova senha/).first().fill(newPassword);
      await page.getByLabel(/Confirmar nova senha/).fill(newPassword);
      await page.getByRole("button", { name: /Salvar nova senha|Atualizar senha/ }).click();
      await expect(page.getByRole("status")).toContainText("Senha atualizada");
      await page.waitForURL(/\/entrar(?:\?|$)/);

      await signIn(page, owner.email, newPassword);
      await expect(page.getByRole("heading", { name: /Cadastrar Nova Obra|Sua primeira obra/ })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });
});
