import { expect, test, type Page } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, waitForPrivateHydration } from "./helpers";

const overflows = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

test.describe("melhorias do celular", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local");
  test.use({ viewport: { width: 375, height: 812 } });

  test("busca em Despesas acha sem acento, mantém os filtros e limpa", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const id = await createWork(page, "Obra da busca");
      const category = await owner.client.from("categories").select("id").eq("work_id", id).limit(1).single();
      const base = { owner_id: owner.id, work_id: id, category_id: category.data!.id, occurred_on: "2026-10-10", amount_cents: 1000 };
      const added = await owner.client.from("expenses").insert([
        { ...base, description: "Locação de betoneira", counterparty: "Depósito São João", paid: true },
        { ...base, description: "Areia média", counterparty: "Depósito São João", paid: false, due_on: "2027-10-10" },
        { ...base, description: "Tinta", paid: true },
      ]);
      expect(added.error).toBeNull();
      await page.goto(`/obras/${id}/despesas`);
      await waitForPrivateHydration(page);
      const rows = page.locator(".data-table tbody tr");
      await expect(rows).toHaveCount(3);
      await page.getByRole("searchbox", { name: "Buscar despesa" }).fill("deposito sao joao");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/busca=/);
      await expect(rows).toHaveCount(2);
      await page.getByRole("link", { name: "A pagar", exact: true }).click();
      await expect(rows).toHaveCount(1);
      await expect(page).toHaveURL(/busca=/);
      expect(await overflows(page)).toBe(false);
      await page.goto(`/obras/${id}/despesas?busca=azulejo`);
      await expect(page.getByText('Nenhuma despesa encontrada para "azulejo".')).toBeVisible();
      await page.getByRole("link", { name: "Limpar busca" }).click();
      await expect(rows).toHaveCount(3);
    } finally { await owner.dispose(); }
  });

  test("atalho Nova despesa: uma obra abre direto, várias pedem para escolher", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const first = await createWork(page, "Casa A");
      await page.goto("/nova-despesa");
      await expect(page).toHaveURL(new RegExp(`/obras/${first}/despesas/nova$`));
      const second = await owner.client.from("works").insert({ owner_id: owner.id, name: "Casa B" }).select("id").single();
      expect(second.error).toBeNull();
      await page.goto("/nova-despesa");
      await page.getByRole("link", { name: "Casa B" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${second.data!.id}/despesas/nova$`));
      await page.goto("/obras");
      await page.getByRole("link", { name: "Nova despesa em Casa A" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${first}/despesas/nova$`));
    } finally { await owner.dispose(); }
  });

  test("sem sessão, o atalho Nova despesa leva ao login", async ({ page }) => {
    await page.goto("/nova-despesa");
    await expect(page).toHaveURL(/\/entrar/);
  });

  test("campo inválido mostra o erro junto dele e some ao corrigir", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const id = await createWork(page, "Obra dos erros");
      await page.goto(`/obras/${id}/diario`);
      await waitForPrivateHydration(page);
      const note = page.getByLabel("O que foi feito");
      await page.getByRole("button", { name: "Salvar registro" }).click();
      await expect(note).toBeFocused();
      await expect(note).toHaveAccessibleDescription("Preencha este campo.");
      await expect(note).toHaveAttribute("aria-invalid", "true");
      const [field, error] = [(await note.boundingBox())!, (await page.locator(".field-error-native").boundingBox())!];
      expect(error.y).toBeGreaterThanOrEqual(field.y + field.height - 1);
      await note.fill("Reboco");
      await expect(page.locator(".field-error-native")).toHaveCount(0);
      await expect(note).not.toHaveAttribute("aria-invalid", "true");
    } finally { await owner.dispose(); }
  });

  test("diário, documento e combinado se corrigem no lugar", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const id = await createWork(page, "Obra das correções");
      const seeds = await Promise.all([
        owner.client.from("work_diary_entries").insert({ owner_id: owner.id, work_id: id, entry_on: "2026-10-01", note: "Reboco eraddo" }),
        owner.client.from("work_files").insert({ owner_id: owner.id, work_id: id, kind: "document", doc_type: "alvara", title: "Alvara", storage_path: `${owner.id}/${id}/${crypto.randomUUID()}.pdf`, mime_type: "application/pdf", size_bytes: 10 }),
        owner.client.from("professional_agreements").insert({ owner_id: owner.id, work_id: id, name: "Zé Pedreiro", kind: "empreitada", agreed_cents: 100_000 }),
      ]);
      for (const seed of seeds) expect(seed.error).toBeNull();

      await page.goto(`/obras/${id}/diario`);
      await waitForPrivateHydration(page);
      await page.getByRole("button", { name: /^Editar registro de/ }).click();
      const entry = page.locator("form").filter({ has: page.locator('input[name="id"]') });
      await entry.getByLabel("O que foi feito").fill("Reboco corrigido");
      await entry.getByRole("button", { name: "Salvar registro" }).click();
      await expect(page.getByText("Reboco corrigido", { exact: true })).toBeVisible();
      await expect(entry).toHaveCount(0);

      await page.goto(`/obras/${id}/documentos`);
      await waitForPrivateHydration(page);
      await page.getByRole("button", { name: "Editar documento Alvara" }).click();
      const doc = page.locator("form").filter({ has: page.locator('input[name="id"]') });
      await doc.getByLabel("Título").fill("Alvará da prefeitura");
      expect(await overflows(page)).toBe(false);
      await doc.getByRole("button", { name: "Salvar documento" }).click();
      await expect(page.getByRole("button", { name: "Editar documento Alvará da prefeitura" })).toBeVisible();

      await page.goto(`/obras/${id}/profissionais`);
      await waitForPrivateHydration(page);
      await page.getByRole("button", { name: "Editar combinado de Zé Pedreiro" }).click();
      const agreement = page.locator("form").filter({ has: page.locator('input[type="hidden"][name="name"]') });
      await agreement.getByLabel(/Valor/).fill("2.500,00");
      expect(await overflows(page)).toBe(false);
      await agreement.getByRole("button", { name: /Salvar/ }).click();
      await expect(page.getByText(/R\$\s*2\.500,00/).first()).toBeVisible();
      const saved = await owner.client.from("professional_agreements").select("name,agreed_cents").eq("work_id", id);
      expect(saved.data).toEqual([{ name: "Zé Pedreiro", agreed_cents: 250_000 }]);
    } finally { await owner.dispose(); }
  });
});
