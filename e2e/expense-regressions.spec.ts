import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, expandExpenseOptions } from "./helpers";

test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } });

test.describe("expense regression proofs", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requires local Supabase");

  test("losing the committed response with five photos does not duplicate the attachments", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Attachment replay fixture");
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.waitForLoadState("networkidle"); // input before hydration fires no React handler
      await page.getByLabel("Valor (R$)").fill("77,00");
      await page.getByLabel("Descrição", { exact: true }).fill("Photo retry");
      await page.route("**/*", async (route) => {
        if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
        await route.fulfill({ status: 200, contentType: "text/x-component", body: '0:{"a":"$@1","b":"","c":false}\n1:{"ok":false,"error":"Fixture scan unavailable"}\n' });
      });
      await page.getByLabel("Foto da nota (opcional)").setInputFiles(Array.from({ length: 5 }, (_, i) => ({ name: `note-${i}.png`, mimeType: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]) })));
      await expect(page.getByText("Fixture scan unavailable")).toBeVisible();
      await page.unrouteAll({ behavior: "wait" });
      let dropped = false;
      await page.route("**/*", async (route) => {
        if (!dropped && route.request().method() === "POST" && route.request().headers()["next-action"]) {
          dropped = true;
          expect((await route.fetch()).ok()).toBe(true);
          await route.abort("failed");
        } else await route.continue();
      });
      await page.getByRole("button", { name: "Salvar despesa", exact: true }).click();
      await expect(page.getByText("Sem sinal. Tire a foto de novo quando tiver sinal.")).toBeVisible();
      await page.getByRole("button", { name: "Salvar despesa", exact: true }).click();
      await expect(page.getByRole("button", { name: "Salvar mesmo assim" })).toBeVisible();
      await page.getByRole("button", { name: "Salvar mesmo assim" }).click();
      await expect(page).toHaveURL(`/obras/${workId}/despesas`);
      const expenses = await owner.client.from("expenses").select("id").eq("work_id", workId);
      expect(expenses.data).toHaveLength(1);
      expect((await owner.client.from("receipts").select("id").eq("expense_id", expenses.data![0].id)).data).toHaveLength(5);
    } finally {
      const paths = (await owner.client.from("receipts").select("storage_path")).data?.map((row) => row.storage_path) ?? [];
      if (paths.length) await owner.client.storage.from("receipts").remove(paths);
      await owner.dispose();
    }
  });

  test("a delayed voice transcription preserves manual corrections", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let started!: () => void;
    const began = new Promise<void>((resolve) => { started = resolve; });
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Delayed voice fixture");
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.waitForLoadState("networkidle"); // input before hydration fires no React handler
      await page.route("**/*", async (route) => {
        if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
        started();
        await gate;
        const result = { ok: true, data: { transcript: "fixture audio", amountCents: 1000, description: "Voice value", counterparty: "Voice supplier", categoryId: null, occurredOn: null } };
        await route.fulfill({ status: 200, contentType: "text/x-component", body: `0:{"a":"$@1","b":"","c":false}\n1:${JSON.stringify(result)}\n` });
      });
      await page.getByRole("button", { name: "Gravar áudio" }).click();
      await page.getByRole("button", { name: "Parar e enviar" }).click();
      await began;
      await page.getByLabel("Valor (R$)").fill("99,00");
      await page.getByLabel("Descrição", { exact: true }).fill("Manual correction");
      release();
      await expect(page.getByLabel("Fornecedor ou profissional")).toHaveValue("Voice supplier");
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("99,00");
      await expect(page.getByLabel("Descrição", { exact: true })).toHaveValue("Manual correction");
    } finally {
      release();
      await page.unrouteAll({ behavior: "wait" });
      await owner.dispose();
    }
  });

  test("losing the committed response and syncing the draft does not duplicate a purchase", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Lost response fixture");
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.waitForLoadState("networkidle"); // input before hydration fires no React handler
      await page.getByLabel("Valor (R$)").fill("77,00");
      await page.getByLabel("Descrição", { exact: true }).fill("Only once");
      let dropped = false;
      await page.route("**/*", async (route) => {
        if (!dropped && route.request().method() === "POST" && route.request().headers()["next-action"]) {
          dropped = true;
          const committed = await route.fetch();
          expect(committed.ok()).toBe(true);
          await route.abort("failed");
        } else await route.continue();
      });
      await page.getByRole("button", { name: "Salvar despesa", exact: true }).click();
      await expect(page.getByText("Sem sinal. Despesa guardada neste aparelho", { exact: false })).toBeVisible();
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect(page.getByText("Enviadas.", { exact: true })).toBeVisible();
      const rows = await owner.client.from("expenses").select("amount_cents").eq("work_id", workId);
      expect(rows.data).toEqual([{ amount_cents: 7700 }]);
      // The next intentional purchase must receive a fresh creation key.
      await page.getByLabel("Valor (R$)").fill("88,00");
      await page.getByLabel("Descrição", { exact: true }).fill("Second purchase");
      await page.getByRole("button", { name: "Salvar despesa", exact: true }).click();
      await expect(page).toHaveURL(`/obras/${workId}/despesas`);
      expect((await owner.client.from("expenses").select("id").eq("work_id", workId)).data).toHaveLength(2);
    } finally { await owner.dispose(); }
  });

  test("a delayed scan preserves fields edited while it was pending", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let started!: () => void;
    const began = new Promise<void>((resolve) => { started = resolve; });
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Delayed scan fixture");
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.waitForLoadState("networkidle"); // input before hydration fires no React handler
      await page.route("**/*", async (route) => {
        if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
        started();
        await gate;
        const result = { ok: true, data: { totalCents: 1000, issueDate: "2026-10-07", description: "Scan", counterpartyName: "Scanned supplier", items: [] } };
        await route.fulfill({ status: 200, contentType: "text/x-component", body: `0:{"a":"$@1","b":"","c":false}\n1:${JSON.stringify(result)}\n` });
      });
      await page.getByLabel("Foto da nota (opcional)").setInputFiles({ name: "note.png", mimeType: "image/png", buffer: Buffer.from("local simulated scan") });
      await began;
      await page.getByLabel("Valor (R$)").fill("99,00");
      await page.getByLabel("Descrição", { exact: true }).fill("Manual correction");
      release();
      // An untouched field still gets the extraction, proving the response was consumed.
      await expect(page.getByLabel("Fornecedor ou profissional")).toHaveValue("Scanned supplier");
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("99,00");
      await expect(page.getByLabel("Descrição", { exact: true })).toHaveValue("Manual correction");
    } finally {
      release();
      await page.unrouteAll({ behavior: "wait" });
      await owner.dispose();
    }
  });

  test("typing while a big photo is shrunk is not overwritten by the scan that follows", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Shrink race fixture");
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.waitForLoadState("networkidle"); // input before hydration fires no React handler
      await page.route("**/*", async (route) => {
        if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
        const result = { ok: true, data: { totalCents: 1000, issueDate: "2026-10-07", description: "Scan", counterpartyName: "Scanned supplier", items: [] } };
        await route.fulfill({ status: 200, contentType: "text/x-component", body: `0:{"a":"$@1","b":"","c":false}
1:${JSON.stringify(result)}
` });
      });
      // 4000x3000 noise: several MB, so the browser takes a moment to shrink it before the scan starts.
      await page.getByLabel("Foto da nota (opcional)").evaluate(async (input: HTMLInputElement) => {
        const canvas = document.createElement("canvas");
        canvas.width = 4000;
        canvas.height = 3000;
        const context = canvas.getContext("2d")!;
        const pixels = context.createImageData(4000, 3000);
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
        transfer.items.add(new File([blob], "note.png", { type: "image/png" }));
        input.files = transfer.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await expect(page.getByRole("button", { name: "Preparando fotos…" })).toBeVisible();
      await page.getByLabel("Valor (R$)").fill("99,00");
      // An untouched field still gets the extraction, proving the scan answered after the typing.
      await expect(page.getByLabel("Fornecedor ou profissional")).toHaveValue("Scanned supplier");
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("99,00");
    } finally {
      await page.unrouteAll({ behavior: "wait" });
      await owner.dispose();
    }
  });
});
