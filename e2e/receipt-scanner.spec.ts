import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, expandExpenseOptions } from "./helpers";

test.describe("foto da nota na despesa", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("resposta da leitura antiga não reaparece depois de selecionar seis fotos", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let received!: () => void;
    const started = new Promise<void>((resolve) => { received = resolve; });
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra leitura pendente ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.route(`**/obras/${workId}/despesas/nova`, async (route) => {
        if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
        const response = await route.fetch();
        received();
        await held;
        await route.fulfill({ response });
      });
      const input = page.getByLabel("Foto da nota (opcional)");
      const pdf = { name: "nota.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") };
      await input.setInputFiles(pdf);
      await started;
      await expect(page.getByRole("button", { name: "Lendo a nota…" })).toBeVisible();
      await input.setInputFiles(Array.from({ length: 6 }, (_, i) => ({ ...pdf, name: `nota-${i}.pdf` })));
      await expect(page.getByText("Escolha no máximo 5 fotos.")).toBeVisible();
      release();
      await expect(page.getByRole("button", { name: "Ler a nota de novo" })).toBeDisabled();
      await expect(page.locator("#scan-error")).toHaveCount(0);
    } finally {
      release();
      await owner.dispose();
    }
  });

  test("seis fotos são recusadas sem leitura; seleção válida volta a funcionar", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra limite ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await expect(page.getByRole("heading", { name: "Nova despesa", exact: true })).toBeVisible();
      const actions: string[] = [];
      page.on("request", (request) => {
        if (request.method() === "POST" && request.headers()["next-action"]) actions.push(request.url());
      });
      const input = page.getByLabel("Foto da nota (opcional)");
      const pdf = { name: "nota.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") };
      await input.setInputFiles(Array.from({ length: 6 }, (_, i) => ({ ...pdf, name: `nota-${i}.pdf` })));
      await expect(page.getByText("Escolha no máximo 5 fotos.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Ler a nota de novo" })).toBeDisabled();
      expect(actions).toHaveLength(0);
      await input.setInputFiles(pdf);
      await expect(page.getByText("Escolha no máximo 5 fotos.")).toHaveCount(0);
      await expect.poll(() => actions.length).toBe(1);
      await expect(page.getByRole("button", { name: "Ler a nota de novo" })).toBeEnabled();
    } finally {
      await owner.dispose();
    }
  });

  test("campo de foto aceita câmera e galeria e a leitura começa sozinha ao escolher a foto", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra Scanner ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);

      const fileInput = page.getByLabel("Foto da nota (opcional)");
      // sem `capture`, o celular oferece câmera, galeria e arquivos (capture forçaria só a câmera)
      await expect(fileInput).not.toHaveAttribute("capture", /.*/);
      await expect(fileInput).toHaveAttribute("accept", "image/jpeg,image/png,image/webp,application/pdf");
      await expect(fileInput).toHaveAttribute("multiple", "");

      await expect(page.getByRole("button", { name: "Gravar áudio" })).toBeVisible();

      await expect(page.getByRole("button", { name: /Ler a nota de novo|Lendo a nota/ })).toHaveCount(0);
      await fileInput.setInputFiles({ name: "nota.png", mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) });
      // escolher a foto já dispara a leitura: sem clicar em nada o botão passa a "Lendo a nota…" ou "Ler a nota de novo"
      await expect(page.getByRole("button", { name: /Lendo a nota|Ler a nota de novo/ })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });

  test("despesa salva com duas fotos mostra as notas na edição e remove uma", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra Foto ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.getByLabel("Valor (R$)").fill("50,00");
      await page.getByLabel("Descrição").fill("Compra com nota");
      const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
      await page.getByLabel("Foto da nota (opcional)").setInputFiles([
        { name: "nota.png", mimeType: "image/png", buffer: png },
        { name: "nota-2.png", mimeType: "image/png", buffer: png },
      ]);
      await expect(page.getByText("2 fotos: nota.png, nota-2.png")).toBeVisible();
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await page.getByRole("link", { name: "Compra com nota" }).click();
      await expect(page.getByRole("link", { name: "Ver nota 1" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Ver nota 2" })).toBeVisible();

      await page.getByRole("link", { name: "Editar", exact: true }).click();
      await page.getByRole("button", { name: "Remover nota 2" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Remover nota" }).click();
      await expect(page.getByRole("link", { name: "Ver nota 2" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Ver nota 1" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });

  test("foto grande é reduzida no aparelho antes de subir", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra Foto Grande ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);

      // 4000×3000 de ruído vira um PNG de vários MB, como a foto de um celular.
      const original = await page.getByLabel("Foto da nota (opcional)").evaluate(async (input: HTMLInputElement) => {
        const canvas = document.createElement("canvas");
        canvas.width = 4000;
        canvas.height = 3000;
        const context = canvas.getContext("2d")!;
        const pixels = context.createImageData(4000, 3000);
        // xorshift32: real noise, so the PNG cannot compress below the shrink threshold
        let seed = 2463534242;
        for (let i = 0; i < pixels.data.length; i += 1) {
          seed ^= seed << 13;
          seed ^= seed >>> 17;
          seed ^= seed << 5;
          pixels.data[i] = i % 4 === 3 ? 255 : seed & 255;
        }
        context.putImageData(pixels, 0, 0);
        const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
        const transfer = new DataTransfer();
        transfer.items.add(new File([blob], "nota.png", { type: "image/png" }));
        input.files = transfer.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        return blob.size;
      });
      expect(original).toBeGreaterThan(1024 * 1024);

      const input = page.getByLabel("Foto da nota (opcional)");
      await expect.poll(() => input.evaluate((el: HTMLInputElement) => el.files?.[0]?.type)).toBe("image/jpeg");
      const shrunk = await input.evaluate(async (el: HTMLInputElement) => {
        const file = el.files![0];
        const bitmap = await createImageBitmap(file);
        return { name: file.name, size: file.size, width: bitmap.width, height: bitmap.height };
      });
      expect(shrunk).toMatchObject({ name: "nota.jpg", width: 2048, height: 1536 });
      expect(shrunk.size).toBeLessThan(original);
      await expect(page.getByRole("button", { name: "Salvar despesa" })).toBeEnabled();
    } finally {
      await owner.dispose();
    }
  });
});
