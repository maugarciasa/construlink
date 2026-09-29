import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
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
    throw new Error("Receipt E2E cleanup is restricted to isolated loopback Supabase.");
  }
  return createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
}

test.describe("comprovantes privados", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");

  // The 12 MiB case crosses the 10 MB default body buffer of the Next.js proxy.
  for (const { label, bytes } of [
    { label: "pequeno", bytes: Buffer.from("%PDF-1.7\nComprovante privado de teste\n%%EOF\n", "utf8") },
    { label: "de 12 MiB", bytes: Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(12 * 1024 * 1024, "%\n"), Buffer.from("%%EOF\n")]) },
  ]) test(`anexa comprovante ${label} e mantém o acesso após recarregar`, async ({ page }) => {
    test.setTimeout(90_000);
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill(`Obra comprovante ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Obra comprovante/ })).toBeVisible();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);

      await page.goto(`/obras/${workId}/comprovantes`);
      await expect(page.getByRole("heading", { name: "Comprovantes", exact: true })).toBeVisible();
      await page.locator("#receipt-file").setInputFiles({
        name: "nota-de-teste.pdf",
        mimeType: "application/pdf",
        buffer: bytes,
      });
      await page.getByRole("button", { name: "Enviar comprovante" }).click();
      await expect(page.getByRole("status")).toHaveText("Comprovante anexado.", { timeout: 30_000 });

      await page.reload();
      await expect(page.getByText("nota-de-teste.pdf", { exact: true })).toBeVisible();
      const popupPromise = page.waitForEvent("popup");
      const signedRequestPromise = page.context().waitForEvent("request", (request) => {
        try {
          return new URL(request.url()).pathname.includes("/object/sign/work-documents/");
        } catch {
          return false;
        }
      });
      await page.getByRole("button", { name: "Abrir comprovante" }).click();
      const [popup, signedRequest] = await Promise.all([popupPromise, signedRequestPromise]);
      expect(popup).toBeTruthy();
      expect(new URL(signedRequest.url()).searchParams.has("token")).toBe(true);
      const signedResponse = await signedRequest.response();
      expect(signedResponse?.status()).toBe(200);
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

