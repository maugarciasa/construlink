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
      await expect(page.getByRole("button", { name: "Enviar fotos de novo" })).toBeVisible();
      await page.getByRole("button", { name: "Seguir sem as fotos que faltam" }).click();
      await expect(page.getByLabel("O que foi feito")).toHaveValue("");
      await expect(page.getByText("Registro salvo com foto inválida", { exact: true })).toHaveCount(1);
      await expect(page.locator('label.ui-button[for="diary-photo"]')).toContainText("Fotografar ou escolher fotos");
      const entries = await owner.client.from("work_diary_entries").select("id").eq("work_id", id).eq("note", "Registro salvo com foto inválida");
      expect(entries.error).toBeNull();
      expect(entries.data).toHaveLength(1);
    } finally { await owner.dispose(); }
  });
  test("tema segue o aparelho até ser escolhido em Minha conta, e a cor do navegador acompanha", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ colorScheme: "dark" });
      await signIn(page, owner.email, owner.password);
      await expect(page).toHaveURL(/\/obras$/);
      await waitForPrivateHydration(page);
      const html = page.locator("html");
      const colors = () => page.evaluate(() => Array.from(document.querySelectorAll('meta[name="theme-color"]')).map(meta => meta.getAttribute("content")));
      await expect(html).toHaveAttribute("data-theme", "dark");
      await expect.poll(colors).toEqual(["#1b2631", "#1b2631"]);
      await page.emulateMedia({ colorScheme: "light" });
      await expect(html).toHaveAttribute("data-theme", "light");
      await expect.poll(colors).toEqual(["#f4f4f4", "#f4f4f4"]);

      await expect(page.getByRole("switch", { name: "Tema escuro" })).toBeHidden();
      await page.getByRole("banner").getByRole("link", { name: "Minha conta" }).click();
      await expect(page.getByRole("heading", { name: "Minha conta", exact: true })).toBeVisible();
      await expect(page.getByRole("radio", { name: "Do aparelho" })).toBeChecked();
      await page.getByText("Escuro", { exact: true }).click();
      await expect(html).toHaveAttribute("data-theme", "dark");
      await page.reload();
      await expect(html).toHaveAttribute("data-theme", "dark");
      await expect(page.getByRole("radio", { name: "Escuro" })).toBeChecked();
      await expect.poll(colors).toEqual(["#1b2631", "#1b2631"]);
      await page.getByText("Do aparelho", { exact: true }).click();
      await expect(html).toHaveAttribute("data-theme", "light");
      await expect.poll(colors).toEqual(["#f4f4f4", "#f4f4f4"]);
    } finally { await owner.dispose(); }
  });

  test("diálogo modal não deixa a página de fundo rolar", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      await expect(page).toHaveURL(/\/obras$/);
      await waitForPrivateHydration(page);
      // conteúdo realmente rolável: sem ele o teste não prova nada
      await page.evaluate(() => {
        const spacer = document.createElement("div");
        spacer.id = "scroll-spacer";
        spacer.style.height = "4000px";
        document.body.appendChild(spacer);
      });
      await page.evaluate(() => window.scrollTo({ top: 400, behavior: "instant" }));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(400);
      // clique via DOM: o clique do Playwright rolaria a página até o botão e zeraria o scrollY
      await page.getByRole("button", { name: "Nova obra" }).evaluate((el: HTMLElement) => el.click());
      await expect(page.getByLabel("Nome da obra")).toBeVisible();
      await expect(page.locator("html")).toHaveCSS("overflow-y", "hidden");
      // roda o mouse sobre o fundo: com o diálogo aberto a página não pode andar
      await page.mouse.move(5, 5);
      await page.mouse.wheel(0, 800);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => window.scrollY)).toBe(400);
      await page.keyboard.press("Escape");
      await expect(page.getByLabel("Nome da obra")).toBeHidden();
      await expect(page.locator("html")).not.toHaveCSS("overflow-y", "hidden");
      // depois de fechar a rolagem volta a funcionar (o estilo já foi checado acima)
      await page.evaluate(() => window.scrollTo({ top: 800, behavior: "instant" }));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(800);
    } finally { await owner.dispose(); }
  });

  test("Salvar envia no primeiro toque com campo de texto focado (cronograma e despesa)", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "toque só no celular");
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Toque ${Date.now()}`);
      await page.goto(`/obras/${workId}/cronograma`);
      await waitForPrivateHydration(page);
      await page.getByLabel("Fase", { exact: true }).fill("Toque fase");
      await page.getByLabel("Início previsto").fill("2026-10-11");
      await page.getByLabel("Fim previsto").fill("2026-10-12");
      await page.getByLabel("Andamento (%)").focus();
      await page.getByRole("button", { name: "Salvar fase" }).tap();
      await expect(page.getByText("Fase salva", { exact: true })).toBeVisible();
      await page.getByLabel("Fase", { exact: true }).fill("Toque fase dois");
      await page.getByLabel("Início previsto").fill("2026-10-13");
      await page.getByLabel("Fim previsto").fill("2026-10-14");
      await page.getByLabel("Andamento (%)").focus();
      await page.getByRole("button", { name: "Salvar fase" }).click();
      await expect(page.getByLabel("Fase", { exact: true })).toHaveValue("");

      await page.goto(`/obras/${workId}/despesas/nova`);
      await waitForPrivateHydration(page);
      await page.getByLabel("Valor (R$)").fill("10,00");
      await page.getByLabel("Descrição", { exact: true }).fill("Toque despesa");
      await page.getByLabel("Descrição", { exact: true }).focus();
      await page.getByRole("button", { name: "Salvar despesa" }).tap();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
    } finally { await owner.dispose(); }
  });

  for (const scale of ["130%", "200%"]) {
    test(`rótulos da barra inferior não cortam com texto ampliado (${scale})`, async ({ page }, info) => {
      test.skip(!info.project.name.startsWith("mobile"), "barra inferior só existe no celular");
      const owner = await createLocalE2EUser();
      try {
        await signIn(page, owner.email, owner.password);
        const workId = await createWork(page, `Texto ${scale} ${Date.now()}`);
        await page.goto(`/obras/${workId}/despesas/nova`);
        await waitForPrivateHydration(page);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, scale);
        const novaOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(novaOverflow).toBeLessThanOrEqual(0);
        await page.evaluate(() => { document.documentElement.style.fontSize = ""; });

        await page.goto(`/obras/${workId}`);
        await waitForPrivateHydration(page);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, scale);
        const labels = page.locator(".mobile-bottom-bar .mobile-bottom-label");
        const count = await labels.count();
        expect(count).toBeGreaterThan(2);
        for (let i = 0; i < count; i += 1) {
          const clipped = await labels.nth(i).evaluate((el) => el.scrollWidth > el.clientWidth + 1);
          expect(clipped, `rótulo ${i} corta horizontalmente a ${scale}`).toBe(false);
          // a 130% cada rótulo cabe em 2 linhas; a 200% a palavra pode partir no meio, mas nunca é cortada
          const lines = await labels.nth(i).evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
          });
          expect(lines, `rótulo ${i} ocupa ${lines} linhas a ${scale}`).toBeLessThanOrEqual(scale === "130%" ? 2 : 4);
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `${info.outputDir}/bottom-bar-${scale.replace("%", "")}.png` });
      } finally { await owner.dispose(); }
    });
  }

  test("paisagem curta (740x360): cabeçalho estático e barra menor que antes (min-height 3.875rem = 62px)", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "barra inferior só existe no celular");
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Paisagem ${Date.now()}`);
      await page.setViewportSize({ width: 740, height: 360 });
      await page.goto(`/obras/${workId}`);
      await waitForPrivateHydration(page);
      const bar = await page.locator(".mobile-bottom-bar").boundingBox();
      expect(bar, "barra inferior visível em paisagem").not.toBeNull();
      expect(bar!.height).toBeLessThanOrEqual(52);
      const header = await page.locator(".app-header").evaluate((el) => getComputedStyle(el).position);
      expect(header).toBe("static");
      await page.screenshot({ path: `${info.outputDir}/landscape-740x360.png` });
    } finally { await owner.dispose(); }
  });

  test("gráfico de meses mostra o anel de foco pelo teclado (sem o esmaecimento que o cortaria)", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Gráfico foco ${Date.now()}`);
      // o gráfico só aparece depois do primeiro lançamento
      const category = await owner.client.from("categories").select("id").eq("work_id", workId).limit(1).single();
      const added = await owner.client.from("expenses").insert({ owner_id: owner.id, work_id: workId, category_id: category.data!.id, occurred_on: new Date().toISOString().slice(0, 10), amount_cents: 1000, description: "Frete", paid: true });
      expect(added.error).toBeNull();
      await page.goto(`/obras/${workId}`);
      await waitForPrivateHydration(page);
      const chart = page.locator(".month-chart");
      // foco pelo teclado (Tab), como um usuário: foco programático não ativa :focus-visible
      for (let i = 0; i < 80; i += 1) {
        if (await chart.evaluate((el) => el === document.activeElement)) break;
        await page.keyboard.press("Tab");
      }
      await expect.poll(() => chart.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
      const style = await chart.evaluate((el) => {
        const s = getComputedStyle(el);
        return { mask: s.maskImage, webkitMask: s.webkitMaskImage, outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth };
      });
      expect(style.mask).toBe("none");
      expect(style.webkitMask).toBe("none");
      expect(style.outlineStyle).toBe("solid");
      expect(style.outlineWidth).toBe("3px");
    } finally { await owner.dispose(); }
  });

  test("Registrar pagamento da lista leva ao formulário de pagamento e erro marca o valor", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Pagamento CTA ${Date.now()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await waitForPrivateHydration(page);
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

  test("nova despesa: o que foi digitado antes de carregar não se perde e Salvar fica à mão", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "comportamento do celular");
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Rede lenta ${Date.now()}`);
      // Safari do iPhone com as barras à mostra; o botão não pode exigir rolagem.
      await page.setViewportSize({ width: 390, height: 664 });
      let release = () => {};
      const loaded = new Promise<void>((resolve) => { release = resolve; });
      await page.route(/_next\/.*\.js/, async (route) => { await loaded; await route.continue().catch(() => {}); });
      await page.goto(`/obras/${workId}/despesas/nova`, { waitUntil: "commit" });
      await page.getByLabel("Valor (R$)").fill("10,00");
      await page.getByLabel("Descrição", { exact: true }).fill("Digitada cedo");
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), "formulário inicial cabe sem rolagem").toBeLessThanOrEqual(0);
      await page.getByText("Vou pagar aos poucos", { exact: true }).click();
      release();
      await waitForPrivateHydration(page);
      await page.waitForLoadState("networkidle");
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("10,00");
      await expect(page.getByLabel("Descrição", { exact: true })).toHaveValue("Digitada cedo");
      await expect(page.getByRole("radio", { name: "Vou pagar aos poucos" })).toBeChecked();
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(page.getByRole("button", { name: "Salvar despesa" })).toBeInViewport({ ratio: 1 });
      await page.getByRole("button", { name: "Salvar despesa" }).tap();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
    } finally { await owner.dispose(); }
  });

  test("nova despesa mobile: erro de foto visível no topo, câmera preserva fotos, erro foca campo e offline não abre teclado", async ({ page, context }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "comportamento específico de toque no celular");
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Nova despesa mobile ${Date.now()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await waitForPrivateHydration(page);

      // 6 fotos selecionadas pelo atalho do topo exibem #photo-error imediatamente sem precisar expandir opções.
      const pdf = { name: "nota.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") };
      // o formulário hidrata depois do cabeçalho: a escolha feita antes disso se perde, então repete até ele responder
      await expect(async () => {
        await page.locator("#receipt").setInputFiles(Array.from({ length: 6 }, (_, i) => ({ ...pdf, name: `nota-${i}.pdf` })));
        await expect(page.locator("#photo-error")).toContainText("no máximo 5 fotos", { timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
      await page.getByLabel("Valor (R$)").fill("50,00");
      await page.getByLabel("Descrição", { exact: true }).fill("Teste foto");
      await page.getByRole("button", { name: "Salvar despesa" }).tap();
      await expect(page.locator("#photo-error")).toBeInViewport();

      // Seleção válida limpa o erro e câmera acrescenta em vez de apagar a foto já escolhida.
      const png = { name: "galeria.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]) };
      await page.locator("#receipt").setInputFiles([png]);
      await expect(page.locator("#photo-error")).toHaveCount(0);
      await page.locator("#receipt-camera").setInputFiles([{ ...png, name: "obra.png" }]);
      await expect(page.getByText("2 fotos: galeria.png, obra.png")).toBeVisible();

      // Remover e fotografar o mesmo arquivo novamente dispara onChange normalmente.
      await page.getByRole("button", { name: "Remover fotos selecionadas" }).tap();
      await expect(page.getByText("2 fotos:")).toHaveCount(0);
      await page.locator("#receipt-camera").setInputFiles([{ ...png, name: "obra.png" }]);
      await expect(page.getByText("obra.png").first()).toBeVisible();
      await page.getByRole("button", { name: "Remover fotos selecionadas" }).tap();

      // Erro de validação do servidor foca o campo inválido.
      await page.getByLabel("Valor (R$)").fill("0,00");
      await page.getByRole("button", { name: "Salvar despesa" }).tap();
      await expect(page.locator("#expense-error")).toContainText("maior que zero");
      await expect(page.getByLabel("Valor (R$)")).toBeFocused();

      // Enfileirar offline no celular não foca Valor (evita abrir o teclado por cima do aviso).
      await page.getByLabel("Valor (R$)").fill("42,00");
      await context.setOffline(true);
      await page.getByRole("button", { name: "Salvar despesa" }).tap();
      await expect(page.getByText("Sem sinal. Despesa guardada neste aparelho")).toBeVisible();
      await expect(page.getByLabel("Valor (R$)")).not.toBeFocused();
      await context.setOffline(false);
      await expect(page.getByText("Enviadas.", { exact: true })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });
});
