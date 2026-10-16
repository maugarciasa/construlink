import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, waitForPrivateHydration } from "./helpers";

test.describe("regressões mobile", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer stack local isolado");
  test("diário e cronograma preservam preenchimento quando o servidor rejeita", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const id = await createWork(page, "Preenchimento mobile");
      await page.goto(`/obras/${id}/cronograma`);
      await waitForPrivateHydration(page);
      await page.getByLabel("Fase", { exact: true }).fill("Pintura preservada");
      await page.getByLabel("Início previsto").fill("2026-10-11");
      await page.getByLabel("Fim previsto").fill("2026-10-10");
      await page.getByLabel("Andamento (%)").fill("35");
      await page.getByRole("button", { name: "Salvar fase" }).click();
      await expect(page.locator("#phase-error")).toBeVisible();
      await expect(page.getByLabel("Fase", { exact: true })).toHaveValue("Pintura preservada");
      await expect(page.getByLabel("Início previsto")).toHaveValue("2026-10-11");
      await expect(page.getByLabel("Andamento (%)")).toHaveValue("35");
      await page.getByLabel("Fim previsto").fill("2026-10-12");
      await page.getByRole("button", { name: "Salvar fase" }).click();
      await expect(page.getByText("Fase salva", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Fase", { exact: true })).toHaveValue("");
      await page.getByLabel("Fase", { exact: true }).fill("Segunda fase preservada");
      await page.getByLabel("Início previsto").fill("2026-10-12");
      await page.getByLabel("Fim previsto").fill("2026-10-11");
      await page.getByRole("button", { name: "Salvar fase" }).click();
      await expect(page.locator("#phase-error")).toBeVisible();
      await expect(page.getByLabel("Fase", { exact: true })).toHaveValue("Segunda fase preservada");
      await page.goto(`/obras/${id}/diario`);
      await waitForPrivateHydration(page);
      await page.getByLabel("O que foi feito").fill("Registro preservado com foto rejeitada");
      await page.getByLabel("Clima").selectOption("nublado");
      await page.getByLabel("Pessoas na obra").fill("4");
      await page.getByLabel("Fotos (opcional)").setInputFiles({ name: "arquivo.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
      await page.getByRole("button", { name: "Salvar registro" }).click();
      await expect(page.locator("#diary-error")).toBeVisible();
      await expect(page.getByLabel("O que foi feito")).toHaveValue("Registro preservado com foto rejeitada");
      await expect(page.getByLabel("Clima")).toHaveValue("nublado");
      await expect(page.getByLabel("Pessoas na obra")).toHaveValue("4");
      await expect(page.locator('label.ui-button[for="diary-photo"]')).toContainText("1 foto");
      await page.getByLabel("Fotos (opcional)").setInputFiles([]);
      await page.getByRole("button", { name: "Salvar registro" }).click();
      await expect(page.getByText("Registro salvo", { exact: true })).toBeVisible();
      await expect(page.getByLabel("O que foi feito")).toHaveValue("");
      await expect(page.locator('label.ui-button[for="diary-photo"]')).toContainText("Fotografar ou escolher fotos");
      await page.getByLabel("O que foi feito").fill("Segundo registro preservado");
      await page.getByLabel("Fotos (opcional)").setInputFiles({ name: "arquivo.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
      await page.getByRole("button", { name: "Salvar registro" }).click();
      await expect(page.locator("#diary-error")).toBeVisible();
      await expect(page.getByLabel("O que foi feito")).toHaveValue("Segundo registro preservado");
      await page.getByLabel("O que foi feito").fill("Registro salvo com foto inválida");
      await page.getByLabel("Fotos (opcional)").setInputFiles({ name: "falsa.png", mimeType: "image/png", buffer: Buffer.from("%PDF-1.4") });
      await page.getByRole("button", { name: "Salvar registro" }).click();
      await expect(page.locator("#diary-error")).toContainText("Entrada já criada");
      await expect(page.getByText("Registro salvo com foto inválida", { exact: true })).toHaveCount(1);
      await expect(page.getByLabel("O que foi feito")).toHaveValue("");
      await expect(page.locator('label.ui-button[for="diary-photo"]')).toContainText("Fotografar ou escolher fotos");
      const entries = await owner.client.from("work_diary_entries").select("id").eq("work_id", id).eq("note", "Registro salvo com foto inválida");
      expect(entries.error).toBeNull();
      expect(entries.data).toHaveLength(1);
    } finally { await owner.dispose(); }
  });
  test("tema escolhido sincroniza a cor do navegador e persiste", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await page.emulateMedia({ colorScheme: "light" });
      await signIn(page, owner.email, owner.password);
      await expect(page).toHaveURL(/\/obras$/);
      await waitForPrivateHydration(page);
      const toggle = page.getByRole("switch", { name: "Tema escuro" });
      await expect(toggle).toHaveAttribute("aria-checked", "false");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      const colors = () => page.evaluate(() => Array.from(document.querySelectorAll('meta[name="theme-color"]')).map(meta => meta.getAttribute("content")));
      await expect.poll(colors).toEqual(["#1b2631", "#1b2631"]);
      await page.reload();
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await expect.poll(colors).toEqual(["#1b2631", "#1b2631"]);
      await page.goto("/conta");
      await expect(page.getByRole("heading", { name: "Minha conta", exact: true })).toBeVisible();
      await expect.poll(colors).toEqual(["#1b2631", "#1b2631"]);
      await toggle.click();
      await expect.poll(colors).toEqual(["#f4f4f4", "#f4f4f4"]);
    } finally { await owner.dispose(); }
  });

  test("diálogo modal não deixa a página de fundo rolar", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      await expect(page).toHaveURL(/\/obras$/);
      await waitForPrivateHydration(page);
      await page.getByRole("button", { name: "Nova obra" }).click();
      await expect(page.getByLabel("Nome da obra")).toBeVisible();
      const overflow = await page.evaluate(() => getComputedStyle(document.documentElement).overflow);
      expect(overflow).toBe("hidden");
      await page.evaluate(() => window.scrollTo({ top: 400, behavior: "instant" }));
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await page.keyboard.press("Escape");
      await expect(page.getByLabel("Nome da obra")).toBeHidden();
      await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe("hidden");
    } finally { await owner.dispose(); }
  });

  test("teclado aberto esconde a barra inferior e o campo focado continua visível", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "barra inferior só existe no celular");
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Teclado ${Date.now()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await waitForPrivateHydration(page);
      const bar = page.locator(".mobile-bottom-bar");
      await expect(bar).toBeVisible();
      await page.getByLabel("Descrição", { exact: true }).focus();
      await expect(bar).toBeHidden();
      await page.getByLabel("Descrição", { exact: true }).blur();
      await expect(bar).toBeVisible();
    } finally { await owner.dispose(); }
  });

  test("rótulos da barra inferior não truncam com texto ampliado (130%)", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "barra inferior só existe no celular");
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Texto ampliado ${Date.now()}`);
      await page.goto(`/obras/${workId}`);
      await waitForPrivateHydration(page);
      await page.evaluate(() => { document.documentElement.style.fontSize = "130%"; });
      const labels = page.locator(".mobile-bottom-bar .mobile-bottom-label");
      const count = await labels.count();
      expect(count).toBeGreaterThan(2);
      for (let i = 0; i < count; i += 1) {
        const clipped = await labels.nth(i).evaluate((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
        expect(clipped).toBe(false);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    } finally { await owner.dispose(); }
  });

  test("paisagem curta mantém a barra inferior compacta", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "barra inferior só existe no celular");
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Paisagem ${Date.now()}`);
      await page.setViewportSize({ width: 740, height: 360 });
      await page.goto(`/obras/${workId}`);
      await waitForPrivateHydration(page);
      const bar = await page.locator(".mobile-bottom-bar").boundingBox();
      expect(bar?.height ?? 999).toBeLessThanOrEqual(64);
      const header = await page.locator(".app-header").evaluate((el) => getComputedStyle(el).position);
      expect(header).toBe("static");
    } finally { await owner.dispose(); }
  });

  test("Registrar pagamento da lista leva ao formulário de pagamento e erro marca o valor", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Pagamento CTA ${Date.now()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.getByLabel("Valor (R$)").fill("1.000,00");
      await page.getByLabel("Descrição", { exact: true }).fill("Parcial CTA");
      await page.getByText("Vou pagar aos poucos", { exact: true }).click();
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await page.getByRole("link", { name: "Registrar pagamento: Parcial CTA" }).click();
      await expect(page).toHaveURL(/#pagamento-form$/);
      const amount = page.getByLabel("Valor pago (R$)");
      await amount.fill("2.000,00");
      await page.locator("#pagamento-form").getByRole("button", { name: "Registrar pagamento" }).click();
      await expect(amount).toHaveAttribute("aria-invalid", "true");
      await expect(amount).toHaveAttribute("aria-describedby", /payment-error/);
      await expect(page.locator("#payment-error")).toBeVisible();
      await expect(amount).toBeFocused();
      await expect(amount).toHaveAttribute("enterkeyhint", "next");
    } finally { await owner.dispose(); }
  });

  test("erro de login é descrito pelos campos e foca o e-mail", async ({ page }) => {
    await page.goto("/entrar");
    await page.getByLabel("E-mail", { exact: true }).fill("ninguem@example.com");
    await page.getByLabel("Senha", { exact: true }).fill("senha-errada-123");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.locator("#login-error")).toBeVisible();
    const email = page.getByLabel("E-mail", { exact: true });
    // credenciais erradas não marcam campo (aria-invalid), por decisão de frontend-premium-auth
    await expect(email).toHaveAttribute("aria-describedby", /login-error/);
    await expect(email).toBeFocused();
    await expect(email).toHaveAttribute("enterkeyhint", "next");
  });
});
