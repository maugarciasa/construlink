import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

function localAdminClient() {
  const url = process.env.CONSTRULINK_E2E_SUPABASE_URL ?? "";
  const secret = process.env.CONSTRULINK_E2E_SECRET_KEY ?? "";
  const parsed = new URL(url);
  if (!secret || parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.port !== "56321") {
    throw new Error("Export E2E cleanup is restricted to isolated loopback Supabase.");
  }
  return createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
}

test.describe("exportação integral privada", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("nega exportação sem sessão", async ({ request }) => {
    const response = await request.get(`/api/obras/${randomUUID()}/export`);
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  });

  test("entrega ZIP completo à sessão autenticada e não o publica em cache", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill(`Obra de exportação ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /^Obra de exportação/ })).toBeVisible();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      workId = new URL(page.url()).pathname.split("/").at(-1)!;

      await page.goto(`/obras/${workId}/comprovantes`);
      await page.locator("#receipt-file").setInputFiles({
        name: "nota-de-exportacao.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.7\nAnexo portátil de teste\n%%EOF\n", "utf8"),
      });
      await page.getByRole("button", { name: "Enviar comprovante" }).click();
      await expect(page.getByRole("status")).toHaveText("Comprovante anexado.", { timeout: 30_000 });
      const document = await owner.client.from("documents").select("id").eq("work_id", workId)
        .eq("original_filename", "nota-de-exportacao.pdf").single();
      if (document.error || !document.data) throw document.error ?? new Error("Ready export attachment not found");

      await page.goto(`/obras/${workId}/financeiro`);
      await expect(page.getByRole("link", { name: "Exportar dados da obra" })).toHaveAttribute("href", `/api/obras/${workId}/export`);
      const response = await page.context().request.get(`/api/obras/${workId}/export`);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe("application/zip");
      expect(response.headers()["cache-control"]).toContain("no-store");
      const zip = await response.body();
      expect(zip.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
      expect(zip.includes(Buffer.from(`attachments/${document.data.id}_nota-de-exportacao.pdf`))).toBe(true);
    } finally {
      try {
        if (workId) {
          const admin = localAdminClient();
          const { data: documents, error } = await admin.from("documents").select("id, storage_path").eq("work_id", workId);
          if (error) throw error;
          const paths = documents?.map(({ storage_path }) => storage_path) ?? [];
          if (paths.length) {
            const removed = await admin.storage.from("work-documents").remove(paths);
            if (removed.error) throw removed.error;
          }
          const documentIds = documents?.map(({ id }) => id) ?? [];
          if (documentIds.length) {
            const deleted = await admin.from("documents").delete().in("id", documentIds);
            if (deleted.error) throw deleted.error;
          }
        }
      } finally {
        await owner.dispose();
      }
    }
  });
});
