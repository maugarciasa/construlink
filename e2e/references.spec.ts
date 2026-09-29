import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

async function importCsv(page: Page, versionLabel: string, competence: string, code: string) {
  await page.getByLabel("Nome da base").fill("Fixture sintética local");
  await page.getByLabel("Identificação da versão").fill(versionLabel);
  await page.getByLabel("Título da publicação").fill("Fixture local");
  await page.getByLabel("Órgão ou fonte informada").fill("Teste local");
  await page.getByLabel("Base de acesso ou licença informada").fill("Dados sintéticos de teste sem fonte de terceiros");
  await page.getByLabel("Competência").fill(competence);
  await page.locator('input[name="sourceFile"]').setInputFiles({
    name: `${versionLabel}.csv`,
    mimeType: "text/csv",
    buffer: Buffer.from(`code;description;unit;unit_price\n${code};Fixture sintética;UN;12,34\n`, "utf8"),
  });
  await page.getByRole("button", { name: "Pré-visualizar" }).click();
  await expect(page.getByText("1 itens validados")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar importação" }).click();
  await expect(page.getByRole("status")).toContainText("1 itens importados");
  await expect(page.getByRole("row").filter({ hasText: versionLabel })).toBeVisible();
}

test.describe("cost references", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requires isolated local Supabase and real Auth session");

  test("opens reference imports from the budget workspace", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill(`Obra de referências ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      const workId = new URL(page.url()).pathname.split("/").at(-1)!;

      await page.goto(`/obras/${workId}/orcamento`);
      await page.getByRole("link", { name: "Referências de custos" }).click();
      await expect(page).toHaveURL(`/obras/${workId}/referencias`);
      await expect(page.getByRole("heading", { name: "Referências de custos", level: 1 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Importar referência de custos" })).toBeVisible();
      await expect(page.getByText("Nenhuma versão de SINAPI ou CUB foi importada nesta obra.")).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });

  test("keeps the selected version when an earlier item search returns late", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let releaseDelayedResponse = () => {};
    let releaseCurrentResponse = () => {};
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill(`Obra de busca ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      const workId = new URL(page.url()).pathname.split("/").at(-1)!;
      await page.goto(`/obras/${workId}/orcamento`);
      await page.getByRole("link", { name: "Referências de custos" }).click();

      await importCsv(page, "race-a", "2026-09", "RACE-001");
      await importCsv(page, "race-b", "2026-10", "RACE-002");

      const firstVersion = page.getByRole("row").filter({ hasText: "race-a" });
      const secondVersion = page.getByRole("row").filter({ hasText: "race-b" });
      const firstSearchRequest = page.waitForRequest((request) => request.method() === "POST" && Boolean(request.headers()["next-action"]));
      await firstVersion.getByRole("button", { name: "Consultar itens" }).click();
      const actionId = (await firstSearchRequest).headers()["next-action"];
      await expect(page.getByRole("cell", { name: "RACE-001" })).toBeVisible();
      const secondSearchResponse = page.waitForResponse((response) => response.request().method() === "POST" && response.request().headers()["next-action"] === actionId);
      await secondVersion.getByRole("button", { name: "Consultar itens" }).click();
      await secondSearchResponse;
      await expect(page.getByRole("cell", { name: "RACE-002" })).toBeVisible();

      let markDelayedResponseReady!: () => void;
      const delayedResponseReady = new Promise<void>((resolve) => { markDelayedResponseReady = resolve; });
      let markDelayedResponseDelivered!: () => void;
      const delayedResponseDelivered = new Promise<void>((resolve) => { markDelayedResponseDelivered = resolve; });
      const delayedResponseGate = new Promise<void>((resolve) => { releaseDelayedResponse = resolve; });
      let markCurrentResponseReady!: () => void;
      const currentResponseReady = new Promise<void>((resolve) => { markCurrentResponseReady = resolve; });
      const currentResponseGate = new Promise<void>((resolve) => { releaseCurrentResponse = resolve; });
      let matchingResponses = 0;
      await page.route("**/referencias", async (route) => {
        const request = route.request();
        if (request.method() === "POST" && request.headers()["next-action"] === actionId) {
          matchingResponses += 1;
          if (matchingResponses === 1) {
            markDelayedResponseReady();
            await delayedResponseGate;
            await route.continue();
            markDelayedResponseDelivered();
            return;
          }
          if (matchingResponses === 2) {
            markCurrentResponseReady();
            await currentResponseGate;
            await route.continue();
            return;
          }
        }
        await route.continue();
      });

      const delayedSearchResponse = page.waitForResponse((response) => response.request().method() === "POST" && response.request().headers()["next-action"] === actionId);
      await page.getByLabel("Buscar itens por código ou descrição").fill("RACE-001");
      await page.getByRole("button", { name: "Buscar" }).click();
      await delayedResponseReady;
      await secondVersion.getByRole("button", { name: "Consultar itens" }).click();
      releaseDelayedResponse();
      await delayedSearchResponse;
      await delayedResponseDelivered;
      await currentResponseReady;
      await expect(page.getByRole("cell", { name: "RACE-001" })).toHaveCount(0);
      releaseCurrentResponse();
      await expect(page.getByRole("cell", { name: "RACE-002" })).toBeVisible();
      await expect(page.getByRole("cell", { name: "RACE-001" })).toHaveCount(0);
      await expect(page.getByText("Nenhum item encontrado para esta busca.")).toHaveCount(0);
    } finally {
      releaseDelayedResponse();
      releaseCurrentResponse();
      await owner.dispose();
    }
  });
});
