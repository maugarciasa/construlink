import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
    throw new Error("Document library E2E cleanup is restricted to isolated loopback Supabase.");
  }
  return createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function deleteDocumentLibraryCounterparty(workId: string, counterpartyId: string) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(workId) || !uuid.test(counterpartyId)) throw new Error("Invalid document-library E2E cleanup ID.");
  const root = process.cwd();
  const projectId = "construlink-local-20260928-a83d";
  if (!readFileSync(resolve(root, "supabase/config.toml"), "utf8").includes(`project_id = "${projectId}"`)) {
    throw new Error("Refusing document-library cleanup outside the isolated local Supabase project.");
  }
  const sql = `delete from public.counterparties where work_id = '${workId}'::uuid and id = '${counterpartyId}'::uuid;`;
  try {
    execFileSync(process.execPath, [resolve(root, "node_modules/supabase/dist/supabase.js"), "db", "query", sql,
      "--local", "--workdir", root, "--output-format", "json"], {
      cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error("Could not clean the document-library counterparty fixture from the isolated local database.");
  }
}

async function saveDocument(page: Page, input: {
  title: string;
  category: "warranty" | "project";
  effectiveOn?: string;
  expiresOn?: string;
  tags: string;
}) {
  await page.locator("#library-new-title-field").fill(input.title);
  await page.locator("#library-new-category").selectOption(input.category);
  await page.locator("#library-new-tags").fill(input.tags);
  if (input.category === "warranty") {
    await page.locator("#library-new-dates-provider").fill("Fabricante teste");
    await page.locator("#library-new-dates-reference").fill(`REF-${input.title}`);
    await page.locator("#library-new-dates-starts").fill(input.effectiveOn ?? "");
    await page.locator("#library-new-dates-expires").fill(input.expiresOn ?? "");
  } else {
    await page.locator("#library-new-dates-starts").fill(input.effectiveOn ?? "");
    await page.locator("#library-new-dates-expires").fill(input.expiresOn ?? "");
  }
  await page.locator("#library-new-file").setInputFiles({
    name: `${input.title.toLocaleLowerCase("pt-BR").replaceAll(" ", "-")}.pdf`,
    mimeType: "application/pdf",
    buffer: Buffer.from(`%PDF-1.7\n${input.title}\n%%EOF\n`, "utf8"),
  });
  await page.getByRole("button", { name: "Adicionar documento" }).click();
  await expect(page.getByText("Documento incluído na biblioteca.")).toBeVisible({ timeout: 30_000 });
}

test.describe("biblioteca privada de documentos", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local, Storage e Auth reais");

  test("valida metadados, filtros móveis, alertas configuráveis e versões imutáveis", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    let counterpartyId: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill(`Obra biblioteca ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Obra biblioteca/ })).toBeVisible();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);

      const stage = await owner.client.from("stages").insert({ work_id: workId, name: "Etapa T20 E2E" }).select("id").single();
      const environment = await owner.client.from("environments").insert({ work_id: workId, name: "Ambiente T20 E2E" }).select("id").single();
      const counterparty = await owner.client.from("counterparties").insert({ work_id: workId, name: "Fornecedor teste" }).select("id").single();
      if (stage.error || environment.error || counterparty.error || !stage.data || !environment.data || !counterparty.data) {
        throw new Error("Could not create document-library filter fixtures.");
      }
      counterpartyId = counterparty.data.id;

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/obras/${workId}/documentos`);
      await expect(page.getByRole("heading", { name: "Biblioteca de documentos", exact: true })).toBeVisible();
      await expect(page.getByText("A biblioteca ainda está vazia")).toBeVisible();
      await expect(page.locator("[data-document-library-hydrated='true']")).toBeVisible();
      await expect(page.locator("#library-notice-window")).toHaveValue("30");
      const asOfDate = await page.locator("[data-warranty-as-of]").getAttribute("data-warranty-as-of");
      expect(asOfDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      await page.locator("#library-new-category").selectOption("warranty");
      await page.locator("#library-new-title-field").fill("Garantia dos metais");
      await page.locator("#library-new-dates-provider").fill("Fornecedor teste");
      await page.locator("#library-new-dates-reference").fill("GAR-123");
      await page.locator("#library-new-dates-starts").fill(asOfDate!);
      await page.locator("#library-new-dates-expires").fill(addDays(asOfDate!, -1));
      await page.locator("#library-new-tags").fill("metais, cozinha");
      await page.locator("#library-new-stage").selectOption(stage.data.id);
      await page.locator("#library-new-environment").selectOption(environment.data.id);
      await page.locator("#library-new-counterparty").selectOption(counterparty.data.id);
      await page.locator("#library-new-file").setInputFiles({
        name: "garantia.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.7\nGarantia original de teste\n%%EOF\n", "utf8"),
      });
      await page.getByRole("button", { name: "Adicionar documento" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "datas do documento" })).toBeVisible();
      await page.locator("#library-new-dates-expires").fill(addDays(asOfDate!, 5));
      await page.getByRole("button", { name: "Adicionar documento" }).click();
      await expect(page.getByText("Documento incluído na biblioteca.")).toBeVisible({ timeout: 30_000 });

      const item = page.locator("article").filter({ has: page.getByRole("heading", { name: "Garantia dos metais" }) }).first();
      await expect(item.getByText("Fornecedor teste · GAR-123")).toBeVisible();
      await expect(item.getByText("v1 · garantia.pdf")).toBeVisible();
      await expect(item.getByText("Garantia próxima do vencimento")).toBeVisible();
      await expect(item.getByText("metais", { exact: true })).toBeVisible();
      await expect(item.getByText("cozinha", { exact: true })).toBeVisible();

      await item.locator('input[type="file"]').setInputFiles({
        name: "garantia-revisada.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.7\nGarantia revisada de teste\n%%EOF\n", "utf8"),
      });
      await item.getByRole("button", { name: "Enviar versão" }).click();
      await expect(item.getByText("Versão 2 incluída.")).toBeVisible({ timeout: 30_000 });
      await expect(item.getByText("v2 · garantia-revisada.pdf")).toBeVisible();
      await expect(item.getByText("v1 · garantia.pdf")).toBeVisible();

      await page.locator("#library-notice-window").fill("3");
      await page.getByRole("button", { name: "Salvar prazo" }).click();
      await expect(page.getByText("Prazo de alerta atualizado.")).toBeVisible();
      await expect(page.getByText("Garantia em dia (1)")).toBeVisible();
      await expect(item.getByText("Garantia em dia")).toBeVisible();

      await saveDocument(page, {
        title: "Garantia vencida",
        category: "warranty",
        effectiveOn: addDays(asOfDate!, -20),
        expiresOn: addDays(asOfDate!, -1),
        tags: "vencida",
      });
      await saveDocument(page, {
        title: "Garantia próxima",
        category: "warranty",
        effectiveOn: asOfDate!,
        expiresOn: addDays(asOfDate!, 2),
        tags: "cozinha, aquecedor",
      });
      await saveDocument(page, {
        title: "Planta da cozinha",
        category: "project",
        effectiveOn: asOfDate!,
        expiresOn: addDays(asOfDate!, 10),
        tags: "planta, cozinha",
      });

      await expect(page.getByText("Garantia vencida (1)")).toBeVisible();
      await expect(page.getByText("Garantia próxima do vencimento (1)")).toBeVisible();
      await expect(page.getByText("Garantia em dia (1)")).toBeVisible();
      await expect(page.getByRole("link", { name: "Garantia vencida", exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Garantia próxima", exact: true })).toBeVisible();

      await page.locator("#library-stage-filter").selectOption(stage.data.id);
      await expect(page.getByText("1 resultado")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Garantia dos metais" })).toBeVisible();
      await page.locator("#library-stage-filter").selectOption("");
      await page.locator("#library-environment-filter").selectOption(environment.data.id);
      await expect(page.getByText("1 resultado")).toBeVisible();
      await page.locator("#library-environment-filter").selectOption("");
      await page.locator("#library-counterparty-filter").selectOption(counterparty.data.id);
      await expect(page.getByText("1 resultado")).toBeVisible();
      await page.locator("#library-counterparty-filter").selectOption("");
      await page.locator("#library-tag-filter").fill("planta");
      await expect(page.getByText("1 resultado")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Planta da cozinha" })).toBeVisible();
      await page.locator("#library-tag-filter").fill("");
      await page.locator("#library-category-filter").selectOption("project");
      await expect(page.getByText("1 resultado")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Planta da cozinha" })).toBeVisible();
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
          const versions = await admin.from("document_library_versions").delete().eq("work_id", workId);
          if (versions.error) throw versions.error;
          const items = await admin.from("document_library_items").delete().eq("work_id", workId);
          if (items.error) throw items.error;
          const documentIds = documents?.map(({ id }) => id) ?? [];
          if (documentIds.length) {
            const deleted = await admin.from("documents").delete().in("id", documentIds);
            if (deleted.error) throw deleted.error;
          }
          if (counterpartyId) deleteDocumentLibraryCounterparty(workId, counterpartyId);
        }
      } finally {
        await owner.dispose();
      }
    }
  });
});
