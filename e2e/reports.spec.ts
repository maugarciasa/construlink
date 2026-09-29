import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { inflateSync } from "node:zlib";
import ExcelJS from "exceljs";
import { createLocalE2EUser } from "./local-supabase";
import { executeFinancialCommand } from "../src/modules/finance/commands";
import { deleteLocalBudgetFixtures, deleteLocalFinancialFixtures } from "../tests/helpers/local-cleanup";
import { cleanupLocalProfessionalRows } from "../tests/helpers/professional-cleanup";

const appUrl = `http://localhost:${process.env.CONSTRULINK_E2E_PORT ?? "3000"}`;

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

function todayCivil() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function readPdfTextStreams(bytes: Uint8Array) {
  const pdf = Buffer.from(bytes);
  const marker = Buffer.from("stream");
  const endMarker = Buffer.from("endstream");
  const text: string[] = [];
  let cursor = 0;
  while (true) {
    const markerIndex = pdf.indexOf(marker, cursor);
    if (markerIndex < 0) break;
    let start = markerIndex + marker.length;
    if (pdf[start] === 13 && pdf[start + 1] === 10) start += 2;
    else if (pdf[start] === 10) start += 1;
    const end = pdf.indexOf(endMarker, start);
    if (end < 0) break;
    let stream = pdf.subarray(start, end);
    if (stream.at(-1) === 10) stream = stream.subarray(0, -1);
    if (stream.at(-1) === 13) stream = stream.subarray(0, -1);
    try { stream = inflateSync(stream); } catch { /* Uncompressed stream. */ }
    text.push(stream.toString("latin1"));
    cursor = end + endMarker.length;
  }
  return text.join("\n").toLowerCase();
}

test.describe("relatórios financeiros", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("filtra eventos e baixa PDF, XLSX e CSV reais", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill("Relatório " + randomUUID());
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Relatório / })).toBeVisible();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      workId = new URL(page.url()).pathname.split("/").at(-1);
      if (!workId || !/^[0-9a-f-]{36}$/i.test(workId)) throw new Error("The created work ID is invalid.");

      const date = todayCivil();
      const fromDate = date.slice(0, 7) + "-01";
      const supplierName = '=HYPERLINK("https://example.invalid","Fornecedor")';
      const expenseDescription = "+Despesa E2E";
      const professionalName = "-Profissional E2E";
      const specialty = "@Pintura";
      const categoryResult = await owner.client.from("categories")
        .insert({ work_id: workId, name: "+Categoria E2E" }).select("id").single();
      if (categoryResult.error) throw categoryResult.error;
      const scopeResult = await owner.client.from("scope_items").insert({
        work_id: workId, name: "Material E2E", item_type: "material", category_id: categoryResult.data.id, unit: "un",
      }).select("id").single();
      if (scopeResult.error) throw scopeResult.error;
      const supplierResult = await owner.client.from("counterparties")
        .insert({ work_id: workId, name: supplierName }).select("id").single();
      if (supplierResult.error) throw supplierResult.error;
      const expense = await executeFinancialCommand(owner.client, workId, randomUUID(), {
        version: 1, type: "record_expense", occurredOn: date, counterpartyId: supplierResult.data.id,
        description: expenseDescription, totalAmountCents: "1234",
        items: [{ scopeItemId: scopeResult.data.id, quantity: "1", unitPrice: "12.34", recognizedQuantity: "1" }],
        installments: [{ dueOn: date, amount: "1234" }],
      });
      expect(expense.type).toBe("record_expense");

      const professionalScope = await owner.client.from("scope_items").insert({
        work_id: workId, name: "Serviço E2E", item_type: "labor", cost_domain: "construction",
        category_id: categoryResult.data.id, unit: "un",
      }).select("id").single();
      if (professionalScope.error) throw professionalScope.error;
      const professional = await owner.client.rpc("save_professional_contract", {
        p_work_id: workId, p_counterparty_id: null, p_professional_name: professionalName,
        p_specialty: specialty, p_phone: null, p_email: null, p_profile_notes: null, p_contract_id: null,
        p_expected_version: null, p_valid_from: date, p_valid_until: null,
        p_payment_terms: "Vencimento definido por medição", p_reason: "Fixture E2E de relatório",
        p_lines: [{ scopeItemId: professionalScope.data.id, pricingMode: "unit", quantity: "1", unitPrice: "0.01" }],
      });
      if (professional.error) throw professional.error;

      await page.goto("/obras/" + workId + "/relatorios");
      await expect(page.getByRole("heading", { name: "Relatórios financeiros" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Indicadores da obra" })).toBeVisible();
      await expect(page.getByText("Custo realizado da construção").locator("..").getByText("R$ 12,34")).toBeVisible();
      await expect(page.getByText("Total a pagar").locator("..").getByText("R$ 12,34")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Contas a pagar" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Contas a pagar" }).getByRole("row").filter({ hasText: supplierName })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Resumo de fornecedores" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Resumo de profissionais" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Resumo de profissionais" }).getByRole("row").filter({ hasText: professionalName })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Gastos por etapa" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Gastos por ambiente" })).toBeVisible();
      await page.locator('input[name="from"]').fill(fromDate);
      await page.locator('input[name="to"]').fill(date);
      await page.locator('select[name="categoryId"]').selectOption(categoryResult.data.id);
      await page.getByRole("button", { name: "Aplicar filtros" }).click();
      await expect(page).toHaveURL(new RegExp("from=" + fromDate));
      await expect(page.getByText(/O compromisso e o custo reconhecido dos eventos somam somente os itens/)).toBeVisible();
      await expect(page.getByText(/pagamento e o caixa de cada evento permanecem integrais/i)).toBeVisible();
      await expect(page.getByRole("region", { name: "Contas a pagar" }).getByRole("columnheader", { name: "Liquidado" })).toBeVisible();

      const pdfDownloadPromise = page.waitForEvent("download");
      await page.getByRole("link", { name: "Baixar PDF" }).click();
      const pdfDownload = await pdfDownloadPromise;
      const pdfPath = await pdfDownload.path();
      expect(pdfDownload.suggestedFilename()).toMatch(/\.pdf$/);
      const pdfBytes = await readFile(pdfPath!);
      expect(pdfBytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
      const pdfText = readPdfTextStreams(pdfBytes);
      expect(pdfText).toContain("436f6e7461732061207061676172");
      expect(pdfText).toContain("52242031322c3334");
      expect(pdfText).toContain("4f20636f6d7072");
      expect(pdfText).toContain(Buffer.from("liquidado", "utf8").toString("hex"));
      expect(pdfText).toContain("4f20636f6d7072");

      const xlsxDownloadPromise = page.waitForEvent("download");
      await page.getByRole("link", { name: "Baixar XLSX" }).click();
      const xlsxDownload = await xlsxDownloadPromise;
      const xlsxPath = await xlsxDownload.path();
      expect(xlsxDownload.suggestedFilename()).toMatch(/\.xlsx$/);
      expect((await readFile(xlsxPath!)).subarray(0, 2).toString("latin1")).toBe("PK");
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile(xlsxPath!);
      expect(workbook.getWorksheet("Resumo financeiro")?.getColumn(1).values.some((value) =>
        typeof value === "string" && value.includes("O compromisso e o custo reconhecido dos eventos"),
      )).toBe(true);
      expect(workbook.getWorksheet("Resumo financeiro")?.getColumn(1).values.some((value) =>
        typeof value === "string" && value.includes("O pagamento e o caixa de cada evento permanecem integrais"),
      )).toBe(true);
      expect(workbook.getWorksheet("Contas a pagar")?.getCell("G3").value).toBe("Liquidado (centavos)");
      const hostileWorkbookValues = [
        [workbook.getWorksheet("Contas a pagar")?.getCell("C4"), supplierName],
        [workbook.getWorksheet("Contas a pagar")?.getCell("D4"), expenseDescription],
        [workbook.getWorksheet("Fornecedores")?.getCell("A3"), supplierName],
        [workbook.getWorksheet("Profissionais")?.getCell("A3"), professionalName],
        [workbook.getWorksheet("Profissionais")?.getCell("B3"), specialty],
      ] as const;
      for (const [cell, expectedText] of hostileWorkbookValues) {
        expect(cell?.value).toBe(expectedText);
        expect(cell?.type).toBe(ExcelJS.ValueType.String);
        expect(cell?.formula).toBeUndefined();
        expect(cell?.hyperlink).toBeUndefined();
      }
      expect(workbook.getWorksheet("Resumo financeiro")?.getCell("B14").value).toBe("1234");
      expect(workbook.getWorksheet("Resumo financeiro")?.getCell("C14").value).toBe("R$ 12,34");
      expect(workbook.getWorksheet("Contas a pagar")?.getCell("D1").value).toBe("1234");
      expect(workbook.getWorksheet("Contas a pagar")?.getCell("F1").value).toBe("R$ 12,34");

      const csvLink = page.getByRole("link", { name: "Baixar CSV" });
      const csvHref = await csvLink.getAttribute("href");
      expect(csvHref).toContain("from=" + fromDate);
      const csvResponse = await page.request.get(new URL(csvHref!, page.url()).toString());
      expect(csvResponse.status()).toBe(200);
      expect(csvResponse.headers()["cache-control"]).toBe("private, no-store");
      const csvResponseText = await csvResponse.text();
      expect(csvResponseText).toContain("contas_a_pagar");
      expect(csvResponseText).toContain("fornecedor;total_de_contrapartes;");
      expect(csvResponseText).toContain("profissional;total_de_contrapartes;");
      expect(csvResponseText).toContain("Custo realizado da construção;;R$ 12,34;1234");
      expect(csvResponseText).toContain("contas_a_pagar;total_de_parcelas;1;R$ 12,34");
      expect(csvResponseText).toContain("aviso_filtros_dimensionais");
      expect(csvResponseText).toContain("O compromisso e o custo reconhecido dos eventos somam somente os itens");
      expect(csvResponseText).toContain("O pagamento e o caixa de cada evento permanecem integrais");
      expect(csvResponseText).toContain("'=HYPERLINK(");
      const csvDownloadPromise = page.waitForEvent("download");
      await csvLink.click();
      const csvDownload = await csvDownloadPromise;
      expect(csvDownload.suggestedFilename()).toMatch(/\.csv$/);
      const csv = await readFile((await csvDownload.path())!, "utf8");
      expect(csv).toContain("\uFEFFsecao;item;referencia;");
      expect(csv).toContain("relatorio;filtro_de;" + fromDate);
    } finally {
      try {
        if (workId) {
          cleanupLocalProfessionalRows(workId);
          deleteLocalFinancialFixtures([workId]);
          deleteLocalBudgetFixtures([workId]);
        }
      } finally {
        await owner.dispose();
      }
    }
  });

  test("recusa usuário anônimo e não revela relatório de obra alheia", async ({ browser, page }) => {
    const owner = await createLocalE2EUser();
    const other = await createLocalE2EUser();
    const otherContext = await browser.newContext({ baseURL: appUrl });
    const otherPage = await otherContext.newPage();
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill("Privacidade " + randomUUID());
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      const workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);

      const anonymousContext = await browser.newContext({ baseURL: appUrl });
      try {
        const anonymous = await anonymousContext.request.get("/api/obras/" + workId + "/relatorios?formato=pdf");
        expect(anonymous.status()).toBe(401);
        const anonymousCsv = await anonymousContext.request.get("/api/obras/" + workId + "/relatorios?formato=csv");
        expect(anonymousCsv.status()).toBe(401);
      } finally {
        await anonymousContext.close();
      }

      await signIn(otherPage, other.email, other.password);
      await expect(otherPage).toHaveURL(/\/obras\/nova$/);
      const foreignStatus = await otherPage.evaluate(async (url) => {
        const response = await fetch(url, { credentials: "same-origin" });
        return response.status;
      }, "/api/obras/" + workId + "/relatorios?formato=xlsx");
      expect(foreignStatus).toBe(404);
      const foreignCsvStatus = await otherPage.evaluate(async (url) => {
        const response = await fetch(url, { credentials: "same-origin" });
        return response.status;
      }, "/api/obras/" + workId + "/relatorios?formato=csv");
      expect(foreignCsvStatus).toBe(404);
    } finally {
      await otherContext.close();
      await owner.dispose();
      await other.dispose();
    }
  });
});
