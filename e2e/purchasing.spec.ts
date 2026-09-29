import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createLocalE2EUser } from "./local-supabase";
import { deleteLocalBudgetFixtures, deleteLocalFinancialFixtures } from "../tests/helpers/local-cleanup";
import { executeFinancialCommand } from "../src/modules/finance/commands";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

function civilDate(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (key: string) => parts.find((item) => item.type === key)?.value ?? "";
  return part("year") + "-" + part("month") + "-" + part("day");
}

function cleanPurchasingRows(workId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(workId)) throw new Error("Refusing purchasing cleanup for an invalid work ID.");
  const root = process.cwd();
  if (!readFileSync(resolve(root, "supabase/config.toml"), "utf8").includes('project_id = "construlink-local-20260928-a83d"')) {
    throw new Error("Refusing purchasing cleanup outside the isolated local database.");
  }
  const sql = [
    "do $cleanup$",
    "begin",
    "  alter table public.supplier_delivery_items disable trigger supplier_delivery_items_immutable;",
    "  alter table public.supplier_deliveries disable trigger supplier_deliveries_immutable;",
    "  alter table public.supplier_order_items disable trigger supplier_order_items_immutable;",
    "  alter table public.supplier_orders disable trigger supplier_orders_immutable;",
    "  alter table public.supplier_quote_decisions disable trigger supplier_quote_decisions_immutable;",
    "  alter table public.supplier_quote_items disable trigger supplier_quote_items_immutable;",
    "  alter table public.supplier_quotes disable trigger supplier_quotes_immutable;",
    "  alter table public.purchasing_command_requests disable trigger purchasing_command_requests_immutable;",
    "  delete from public.supplier_delivery_items where work_id = '__WORK_ID__'::uuid;",
    "  delete from public.supplier_deliveries where work_id = '__WORK_ID__'::uuid;",
    "  delete from public.supplier_order_items where work_id = '__WORK_ID__'::uuid;",
    "  delete from public.supplier_orders where work_id = '__WORK_ID__'::uuid;",
    "  delete from public.supplier_quote_decisions where work_id = '__WORK_ID__'::uuid;",
    "  delete from public.supplier_quote_items where work_id = '__WORK_ID__'::uuid;",
    "  delete from public.supplier_quotes where work_id = '__WORK_ID__'::uuid;",
    "  delete from public.purchasing_command_requests where work_id = '__WORK_ID__'::uuid;",
    "  alter table public.supplier_delivery_items enable trigger supplier_delivery_items_immutable;",
    "  alter table public.supplier_deliveries enable trigger supplier_deliveries_immutable;",
    "  alter table public.supplier_order_items enable trigger supplier_order_items_immutable;",
    "  alter table public.supplier_orders enable trigger supplier_orders_immutable;",
    "  alter table public.supplier_quote_decisions enable trigger supplier_quote_decisions_immutable;",
    "  alter table public.supplier_quote_items enable trigger supplier_quote_items_immutable;",
    "  alter table public.supplier_quotes enable trigger supplier_quotes_immutable;",
    "  alter table public.purchasing_command_requests enable trigger purchasing_command_requests_immutable;",
    "end;",
    "$cleanup$;",
  ].join("\n").replaceAll("__WORK_ID__", workId);
  const cli = resolve(root, "node_modules/supabase/dist/supabase.js");
  execFileSync(process.execPath, [cli, "db", "query", sql, "--local", "--workdir", root, "--output-format", "json"], {
    cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
}

test.describe("cotações e compras", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("compara propostas, confirma um pedido, reconhece entrega parcial e cancela saldo não pago", async ({ page }) => {
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill("Obra compras " + randomUUID());
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Obra compras/ })).toBeVisible();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);

      const category = await owner.client.from("categories").select("id").eq("work_id", workId!).limit(1).single();
      if (category.error) throw category.error;
      const scope = await owner.client.from("scope_items").insert({
        work_id: workId!, name: "Bloco estrutural", item_type: "material", cost_domain: "construction",
        category_id: category.data.id, unit: "un",
      }).select("id").single();
      if (scope.error) throw scope.error;

      await page.goto("/obras/" + workId + "/compras");
      // A rejected quote must not leave the new supplier behind; the retry below must reuse one record.
      await page.locator('select[name="counterpartyId"]').selectOption("__new");
      await page.getByLabel("Nome do fornecedor").fill("Loja de materiais");
      await page.getByLabel("Identificação da cotação").fill("   ");
      await page.getByLabel("Item do orçamento").selectOption(scope.data.id);
      await page.getByLabel("Quantidade").fill("2");
      await page.getByLabel("Preço unitário (R$)").fill("10");
      await page.getByRole("button", { name: "Salvar cotação" }).click();
      await expect(page.getByText("Revise fornecedor, datas, itens e desconto antes de salvar.")).toBeVisible();
      const orphan = await owner.client.from("counterparties").select("id").eq("work_id", workId).eq("name", "Loja de materiais");
      expect(orphan.data).toEqual([]);

      await page.locator('select[name="counterpartyId"]').selectOption("__new");
      await page.getByLabel("Nome do fornecedor").fill("Loja de materiais");
      await page.getByLabel("Identificação da cotação").fill("Proposta com frete");
      await page.getByLabel("Item do orçamento").selectOption(scope.data.id);
      await page.getByLabel("Quantidade").fill("2");
      await page.getByLabel("Preço unitário (R$)").fill("10");
      await page.getByLabel("Frete (R$)").fill("1,00");
      await page.getByLabel("Desconto (R$)").fill("0,50");
      await page.getByRole("button", { name: "Salvar cotação" }).click();
      await expect(page.getByRole("status")).toHaveText("Cotação salva como revisão 1.");
      await expect(page.getByRole("heading", { name: "Proposta com frete" })).toBeVisible();

      const supplier = await owner.client.from("counterparties").select("id")
        .eq("work_id", workId).eq("name", "Loja de materiais").single();
      if (supplier.error) throw supplier.error;
      await page.locator('select[name="counterpartyId"]').selectOption(supplier.data.id);
      await page.getByLabel("Identificação da cotação").fill("Alternativa sem frete");
      await page.getByLabel("Item do orçamento").selectOption(scope.data.id);
      await page.getByLabel("Quantidade").fill("2");
      await page.getByLabel("Preço unitário (R$)").fill("9.50");
      await page.getByLabel("Frete (R$)").fill("0,00");
      await page.getByLabel("Desconto (R$)").fill("0,00");
      await page.getByRole("button", { name: "Salvar cotação" }).click();
      await expect(page.getByRole("status")).toHaveText("Cotação salva como revisão 1.");
      await expect(page.getByRole("heading", { name: "Alternativa sem frete" })).toBeVisible();

      const selectedQuote = page.locator("article").filter({ hasText: "Proposta com frete" });
      await expect(selectedQuote.getByText("R$ 20,50")).toBeVisible();
      await selectedQuote.getByRole("button", { name: "Aprovar e criar pedido" }).click();
      await expect(selectedQuote.getByText("Aprovada como pedido", { exact: true })).toBeVisible();

      const operation = await owner.client.from("operations").select("id,counterparty_id,version")
        .eq("work_id", workId).eq("status", "confirmed").order("created_at", { ascending: false }).limit(1).single();
      if (operation.error) throw operation.error;
      const { data: work } = await owner.client.from("works").select("timezone").eq("id", workId).single();
      const today = civilDate(work!.timezone);
      const payable = await executeFinancialCommand(owner.client, workId!, randomUUID(), {
        version: 1, type: "create_obligation", occurredOn: today, operationId: operation.data.id,
        expectedVersion: operation.data.version, counterpartyId: operation.data.counterparty_id,
        installments: [{ dueOn: "2099-01-28", amount: "2050" }],
      });
      expect(payable.type).toBe("create_obligation");

      const selectedOrder = page.locator("article").filter({ hasText: "Proposta com frete" }).last();
      await selectedOrder.getByLabel("Quantidade recebida").fill("1");
      await selectedOrder.getByRole("button", { name: "Confirmar entrega" }).click();
      await expect(selectedOrder.getByRole("status")).toHaveText("Entrega registrada no livro de custos, sem criar outro compromisso.");
      await expect(selectedOrder.getByText(/Recebido: 1 un/)).toBeVisible();

      await selectedOrder.getByText("Cancelar saldo não entregue").click();
      await selectedOrder.getByLabel("Motivo").fill("Saldo não será entregue");
      await selectedOrder.getByRole("button", { name: "Cancelar saldo" }).click();
      await expect(selectedOrder.getByText("Não há quantidade pendente para receber.", { exact: true })).toBeVisible();

      const summary = await owner.client.rpc("financial_summary", { p_work_id: workId, p_as_of: today });
      if (summary.error) throw summary.error;
      expect(summary.data).toMatchObject({
        recognized: { construction: "1025" },
        commitmentOpen: { construction: "0" },
        payableCents: "1025",
      });
    } finally {
      if (workId && /^[0-9a-f-]{36}$/i.test(workId)) {
        cleanPurchasingRows(workId);
        deleteLocalFinancialFixtures([workId]);
        deleteLocalBudgetFixtures([workId]);
      }
      await owner.dispose();
    }
  });
});
