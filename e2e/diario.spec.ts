import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, secondaryContext, navigateSection } from "./helpers";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");

test.describe("diário de obra", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("dono registra com foto; lançador registra e vê só o dele", async ({ page, browser }) => {
    const owner = await createLocalE2EUser();
    const launcher = await createLocalE2EUser();
    const launcherContext = await secondaryContext(browser);
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra Diário ${randomUUID()}`);

      await page.goto(`/obras/${workId}/diario`);
      await expect(page.getByText("Nenhum registro ainda")).toBeVisible();
      await page.getByLabel("O que foi feito").fill("Concretagem da laje");
      await page.getByLabel("Pessoas na obra").fill("4");
      await page.getByLabel("Fotos (opcional)").setInputFiles({ name: "laje.png", mimeType: "image/png", buffer: PNG });
      await page.getByRole("button", { name: "Salvar registro" }).click();
      await expect(page.getByText("Concretagem da laje")).toBeVisible();
      const photo = page.getByRole("img", { name: /^Foto do diário de \d\d\/\d\d$/ });
      await expect(photo).toHaveCount(1);
      await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);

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

      await navigateSection(guest, "Diário");
      await expect(guest.getByRole("heading", { name: "Diário", level: 1 })).toBeVisible();
      await expect(guest.getByText("Concretagem da laje")).toHaveCount(0);
      await guest.getByLabel("O que foi feito").fill("Alvenaria do térreo");
      await guest.getByLabel("Fotos (opcional)").setInputFiles({ name: "parede.png", mimeType: "image/png", buffer: PNG });
      await guest.getByRole("button", { name: "Salvar registro" }).click();
      await expect(guest.getByText("Alvenaria do térreo")).toBeVisible();
      const own = guest.getByRole("img", { name: /^Foto do diário de/ });
      await expect(own).toHaveCount(1);
      await expect.poll(() => own.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1);
      await expect(guest.getByText("Concretagem da laje")).toHaveCount(0);
      await expect(guest.getByRole("button", { name: /^Excluir registro/ })).toHaveCount(0);
      // lançador não enxerga o cronograma (com streaming, o notFound() vem com status 200)
      await guest.goto(`/obras/${workId}/cronograma`);
      await expect(guest.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
      await expect(guest.getByRole("heading", { name: "Cronograma", level: 1 })).toHaveCount(0);

      // o dono vê as duas e pode excluir
      await page.goto(`/obras/${workId}/diario`);
      await expect(page.getByText("Alvenaria do térreo")).toBeVisible();
      await expect(page.getByText("Concretagem da laje")).toBeVisible();
      await expect(page.getByRole("button", { name: /^Excluir registro/ })).toHaveCount(2);
    } finally {
      await launcherContext.close();
      await launcher.dispose();
      await owner.dispose();
    }
  });

  test("foto que falha é reenviada no mesmo registro, sem duplicar", async ({ page }, testInfo) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra Reenvio ${randomUUID()}`);
      await page.goto(`/obras/${workId}/diario`);
      const good = { name: "boa.png", mimeType: "image/png", buffer: PNG };
      const broken = { name: "quebrada.png", mimeType: "image/png", buffer: Buffer.from("não é imagem") };
      const photos = page.getByLabel("Fotos (opcional)");
      const retry = page.getByRole("button", { name: "Enviar fotos de novo" });
      const remove = page.getByRole("button", { name: /^Excluir registro/ });
      const images = page.getByRole("img", { name: /^Foto do diário de/ });

      await page.getByLabel("O que foi feito").fill("Reboco da fachada");
      await photos.setInputFiles([good, broken]);
      await page.getByRole("button", { name: "Salvar registro" }).click();
      await expect(page.getByText(/a foto 2 não subiu/)).toBeVisible();
      for (const [width, height] of [[1366, 768], [1440, 900], [375, 812]]) {
        await page.setViewportSize({ width, height });
        await retry.scrollIntoViewIfNeeded();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: testInfo.outputPath(`reenvio-${width}.png`) });
      }
      await photos.setInputFiles([good]);
      await retry.click();
      await expect(page.getByText("Registro salvo")).toBeVisible();
      await expect(remove).toHaveCount(1);
      await expect(images).toHaveCount(1);

      await page.getByLabel("O que foi feito").fill("Pintura interna");
      await photos.setInputFiles([broken]);
      await page.getByRole("button", { name: "Salvar registro" }).click();
      await page.getByRole("button", { name: "Seguir sem as fotos que faltam" }).click();
      await expect(page.getByRole("button", { name: "Salvar registro" })).toBeVisible();
      await expect(remove).toHaveCount(2);
      await expect(images).toHaveCount(1);
    } finally {
      await owner.dispose();
    }
  });
});
