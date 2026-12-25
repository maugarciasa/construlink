import { expect, test, type Page } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, openMobileNavigation, signIn, waitForPrivateHydration } from "./helpers";

type Owner = Awaited<ReturnType<typeof createLocalE2EUser>>;
const PDF = Buffer.from("%PDF-1.4\n%%EOF");
const isoDay = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** Dono com uma obra pronta; o teste recebe o id e a página já aberta nela. */
async function withWork(page: Page, name: string, run: (owner: Owner, workId: string) => Promise<void>) {
  const owner = await createLocalE2EUser();
  try {
    await signIn(page, owner.email, owner.password);
    await run(owner, await createWork(page, name));
  } finally {
    await owner.dispose();
  }
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await waitForPrivateHydration(page);
}

async function insertExpense(owner: Owner, workId: string, expense: { description: string; amount_cents: number; due_on: string }) {
  const category = await owner.client.from("categories").select("id").eq("work_id", workId).limit(1).single();
  if (category.error) throw category.error;
  const inserted = await owner.client.from("expenses").insert({ owner_id: owner.id, work_id: workId, category_id: category.data.id, paid: false, ...expense });
  if (inserted.error) throw inserted.error;
}

test.describe("desfazer, retomar e tentar de novo no celular", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  test.slow();

  test("nova despesa volta como estava depois de sair ou recarregar e some depois de salva", async ({ page }) => {
    await withWork(page, "Obra rascunho", async (_owner, workId) => {
      const amount = page.getByLabel("Valor (R$)");
      const description = page.getByLabel("Descrição");
      const recovered = page.getByRole("status").filter({ hasText: "Rascunho recuperado" });
      const form = `/obras/${workId}/despesas/nova`;

      await open(page, form);
      await expect(recovered).toHaveCount(0);
      await amount.fill("321,00");
      await description.fill("Pedreiro da laje");
      await page.reload();
      await expect(recovered).toBeVisible();
      await expect(amount).toHaveValue("321,00");
      await expect(description).toHaveValue("Pedreiro da laje");

      await open(page, `/obras/${workId}/despesas`);
      await open(page, form);
      await expect(amount).toHaveValue("321,00");
      await page.getByRole("button", { name: "Descartar" }).tap();
      await expect(recovered).toHaveCount(0);
      await expect(amount).toHaveValue("");
      await page.reload();
      await waitForPrivateHydration(page);
      await expect(amount).toHaveValue("");

      await amount.fill("45,00");
      await description.fill("Areia lavada");
      await page.reload();
      await expect(recovered).toBeVisible();
      await page.getByRole("button", { name: "Salvar despesa" }).tap();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await expect(page.getByRole("status").filter({ hasText: /Despesa salva: R\$\s45,00\./ })).toBeVisible();
      await expect(page.getByRole("link", { name: "Areia lavada" })).toBeVisible();
      await open(page, form);
      await expect(recovered).toHaveCount(0);
      await expect(amount).toHaveValue("");
    });
  });

  test("sair da conta apaga o rascunho do aparelho", async ({ page }) => {
    await withWork(page, "Obra saída", async (_owner, workId) => {
      await open(page, `/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("99,00");
      const drafts = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("construlink:nova-despesa:")).length);
      await expect.poll(drafts).toBe(1);
      await open(page, "/obras");
      await openMobileNavigation(page);
      await page.getByRole("dialog", { name: "Navegação principal" }).getByRole("button", { name: "Sair" }).tap();
      await expect(page).toHaveURL(/\/entrar/);
      expect(await drafts()).toBe(0);
    });
  });

  test("conta vencida aparece no Resumo e o pagamento marcado por engano é desfeito", async ({ page }) => {
    await withWork(page, "Obra contas", async (owner, workId) => {
      await insertExpense(owner, workId, { description: "Aluguel da betoneira", amount_cents: 35_000, due_on: isoDay(-20) });
      await open(page, `/obras/${workId}`);
      const payables = page.getByRole("region", { name: "A pagar" });
      await expect(payables.getByRole("heading", { name: "Já venceram" })).toBeVisible();
      await expect(payables.getByRole("listitem")).toContainText(["Aluguel da betoneira"]);
      await expect(payables.getByRole("listitem")).toContainText([/R\$\s350,00/]);

      await open(page, `/obras/${workId}/despesas`);
      const pay = page.getByRole("button", { name: "Marcar como paga: Aluguel da betoneira" });
      await pay.tap();
      await expect(pay).toHaveCount(0);
      const undo = page.getByRole("button", { name: "Desfazer" });
      await expect(undo).toBeVisible();
      expect((await undo.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await undo.tap();
      await expect(page.getByRole("status").filter({ hasText: "a despesa voltou para A pagar" })).toBeVisible();
      await expect(pay).toBeVisible();
      await expect(undo).toHaveCount(0);
      const row = await owner.client.from("expenses").select("paid,due_on").eq("work_id", workId).single();
      expect(row.data).toEqual({ paid: false, due_on: isoDay(-20) });
    });
  });

  test("fase do cronograma é editada com os campos preenchidos", async ({ page }) => {
    await withWork(page, "Obra fases", async (owner, workId) => {
      const phase = await owner.client.from("work_phases").insert({ owner_id: owner.id, work_id: workId, name: "Fundação", planned_start: "2026-01-05", planned_end: "2026-02-10", percent_done: 60 });
      if (phase.error) throw phase.error;
      await open(page, `/obras/${workId}/cronograma`);
      const edit = page.getByRole("button", { name: "Editar fase Fundação" });
      await edit.tap();
      const form = page.locator("form", { has: page.getByRole("button", { name: "Salvar fase" }) }).filter({ visible: true });
      await expect(form.getByLabel("Fase", { exact: true })).toHaveValue("Fundação");
      await expect(form.getByLabel("Início previsto")).toHaveValue("2026-01-05");
      await expect(form.getByLabel("Fim previsto")).toHaveValue("2026-02-10");
      await expect(form.getByLabel("Andamento (%)")).toHaveValue("60");
      await form.getByLabel("Fim previsto").fill("2026-02-20");
      await form.getByRole("button", { name: "Salvar fase" }).tap();
      await expect(page.getByRole("status").filter({ hasText: "Fase salva." })).toBeVisible();
      await expect(edit).toBeFocused();
      await expect(page.getByText("05/01 – 20/02")).toBeVisible();
      await expect(page.getByRole("progressbar", { name: "Andamento de Fundação" })).toHaveAttribute("value", "60");
    });
  });

  test("documento abre mesmo depois de o link da página vencer", async ({ page, context }) => {
    await withWork(page, "Obra documentos", async (_owner, workId) => {
      await open(page, `/obras/${workId}/documentos`);
      await page.getByLabel("Tipo").selectOption("alvara");
      await page.getByLabel("Título").fill("Alvará");
      await page.getByLabel("Arquivo").setInputFiles({ name: "alvara.pdf", mimeType: "application/pdf", buffer: PDF });
      await page.getByRole("button", { name: "Enviar documento" }).tap();
      const link = page.getByRole("link", { name: "Abrir Alvará" });
      await expect(link).toBeVisible();
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

      // com o link ainda válido, abre direto em outra aba
      const popup = context.waitForEvent("page");
      await link.tap();
      await (await popup).close();

      // com o link vencido, o toque pede outro ao servidor e abre na mesma aba
      await page.evaluate(() => { const later = Date.now() + 10 * 60_000; Date.now = () => later; });
      const renewed = page.waitForRequest((r) => r.method() === "POST" && Boolean(r.headers()["next-action"]));
      const opened = page.waitForRequest((r) => r.isNavigationRequest() && r.url().includes("/storage/v1/object/sign/work-files/"));
      await link.tap();
      await renewed;
      const request = await opened;
      expect((await page.request.get(request.url())).status()).toBe(200);
    });
  });
});
