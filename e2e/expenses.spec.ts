import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, expandExpenseOptions } from "./helpers";
import type { Page } from "@playwright/test";

/** Tentativas automáticas gravadas no rascunho do IndexedDB; null quando o rascunho não está mais na fila. */
function queuedAttempts(page: Page, description: string) {
  return page.evaluate((wanted) => new Promise<number | null>((resolve, reject) => {
    const open = indexedDB.open("construlink-drafts", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction("expenses").objectStore("expenses").getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const draft = (request.result as { description?: string; attempts?: number }[]).find((d) => d.description === wanted);
        db.close();
        resolve(draft ? (draft.attempts ?? 0) : null);
      };
    };
  }), description);
}

test.describe("despesas da obra", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");

  test("criar obra, lançar despesa, conferir no resumo, editar e excluir", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);

      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.getByLabel("Valor (R$)").fill("1.234,56");
      await page.getByLabel("Descrição").fill("Cimento CP-II");
      await expect(page.getByRole("group", { name: "Categoria" }).getByRole("radio", { name: "Materiais" })).toBeChecked();
      await page.getByLabel("Fornecedor ou profissional").fill("Depósito Central");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await expect(page.getByRole("link", { name: "Cimento CP-II" })).toBeVisible();

      await page.goto(`/obras/${workId}`);
      await expect(page.getByText(/R\$\s*1\.234,56/).first()).toBeVisible();

      await page.goto(`/obras/${workId}/despesas`);
      await page.getByRole("link", { name: "Cimento CP-II" }).click();
      await expect(page.getByRole("heading", { name: "Cimento CP-II", level: 1 })).toBeVisible();
      await page.getByRole("link", { name: "Editar", exact: true }).click();
      await page.getByLabel("Valor (R$)").fill("2.000,00");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await expect(page.getByText(/R\$\s*2\.000,00/).first()).toBeVisible();

      await page.getByRole("link", { name: "Cimento CP-II" }).click();
      await page.getByRole("link", { name: "Editar", exact: true }).click();
      await page.getByRole("button", { name: "Excluir despesa" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Excluir despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await expect(page.getByRole("link", { name: "Cimento CP-II" })).toHaveCount(0);
    } finally {
      await owner.dispose();
    }
  });

  test("valor zero mostra erro e não grava", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.getByLabel("Valor (R$)").fill("0,00");
      await page.getByLabel("Descrição").fill("Nada");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page.locator("#expense-error")).toContainText("maior que zero");
      await page.goto(`/obras/${workId}/despesas`);
      await expect(page.getByRole("heading", { name: "Sem despesas" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });

  test("salvar e lançar outra limpa a tela, mantém categoria e avisa duplicidade", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      // Valor only takes focus on open with a mouse; on a phone the keyboard would hide the photo and voice shortcuts.
      if (test.info().project.name === "desktop") await expect(page.getByLabel("Valor (R$)")).toBeFocused();
      else await expect(page.getByLabel("Valor (R$)")).not.toBeFocused();
      await page.getByText("Serviços", { exact: true }).click();
      await page.getByLabel("Valor (R$)").fill("80,00");
      await page.getByLabel("Descrição").fill("Frete");
      await page.getByRole("button", { name: "Salvar e lançar outra" }).click();
      await expect(page.getByRole("status").filter({ hasText: "Despesa salva." })).toBeVisible();
      await expect(page).toHaveURL(/\/despesas\/nova$/);
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("");
      await expect(page.getByLabel("Descrição")).toHaveValue("");
      await expect(page.getByLabel("Valor (R$)")).toBeFocused();
      await expect(page.getByRole("radio", { name: "Serviços" })).toBeChecked();

      await page.getByLabel("Valor (R$)").fill("80,00");
      await page.getByLabel("Descrição").fill("Frete de novo");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "Já existe uma despesa igual neste dia: Frete" })).toBeVisible();
      await page.getByRole("button", { name: "Revisar" }).click();
      await expect(page.getByRole("button", { name: "Salvar mesmo assim" })).toHaveCount(0);
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await page.getByRole("button", { name: "Salvar mesmo assim" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await expect(page.getByRole("link", { name: "Frete", exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: "Frete de novo" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });

  test("vou pagar depois em parcelas e diárias de mão de obra", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.getByText("Mão de obra", { exact: true }).click();
      await page.getByLabel("Dias").fill("5");
      await page.getByLabel("Diária (R$)").fill("240,00");
      await page.getByRole("button", { name: "Usar total" }).click();
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("1.200,00");
      await page.getByLabel("Descrição").fill("Pedreiro");
      await page.getByText("Vou pagar depois", { exact: true }).click();
      await page.getByLabel("Vencimento").fill("2026-11-10");
      await page.getByLabel("Parcelas").fill("3");
      await expect(page.getByText(/3 × R\$\s*400,00/)).toBeVisible();
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
      await expect(page.getByRole("link", { name: "Pedreiro (1/3)" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Pedreiro (3/3)" })).toBeVisible();

      await page.getByRole("link", { name: "Pedreiro (2/3)" }).click();
      await expect(page.getByText("2 de 3", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: "Editar", exact: true }).click();
      await expect(page.getByText("Parcela 2 de 3.")).toBeVisible();
      await expect(page.getByLabel("Vencimento")).toHaveValue("2026-12-10");
      await expect(page.getByLabel("Parcelas")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Salvar e lançar outra" })).toHaveCount(0);
    } finally {
      await owner.dispose();
    }
  });

  test("parcelada com foto que falhou: reenviar não cria outra compra", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.getByLabel("Valor (R$)").fill("90,00");
      await page.getByLabel("Descrição").fill("Janela");
      await page.getByText("Vou pagar depois", { exact: true }).click();
      await page.getByLabel("Vencimento").fill("2026-11-15");
      await page.getByLabel("Parcelas").fill("3");
      // formato que o upload recusa: a compra é salva e a foto falha
      await page.getByLabel("Foto da nota (opcional)").setInputFiles({ name: "nota.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page.getByText(/Despesa salva, mas a foto não subiu/)).toBeVisible();
      await expect(page.getByLabel("Parcelas")).toHaveCount(0);
      await expect(page.getByLabel("Valor (R$)")).not.toBeEditable();

      for (let attempt = 0; attempt < 2; attempt++) {
        await page.getByRole("button", { name: "Salvar despesa" }).click();
        await expect(page.getByText(/Esta compra parcelada já foi salva/)).toBeVisible();
        await expect(page.getByLabel("Parcelas")).toHaveCount(0);
        await expect(page.getByLabel("Valor (R$)")).not.toBeEditable();
      }

      await page.goto(`/obras/${workId}/despesas`);
      await expect(page.getByRole("link", { name: /^Janela/ })).toHaveCount(3);
      await expect(page.getByRole("link", { name: "Janela (1/3)" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });

  test("categoria com despesa não pode ser excluída", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.getByLabel("Valor (R$)").fill("10,00");
      await page.getByLabel("Descrição").fill("Prego");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));

      await page.goto(`/obras/${workId}/categorias`);
      await page.getByRole("button", { name: "Excluir categoria Materiais" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Excluir categoria" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "Categoria tem despesas" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });

  test("orçamento salva ao sair do campo", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await page.goto(`/obras/${workId}/orcamento`);
      const field = page.getByLabel("Valor previsto de Materiais");
      await field.fill("5.000,00");
      await field.blur();
      await expect.poll(async () => {
        await page.reload();
        return page.getByLabel("Valor previsto de Materiais").inputValue();
      }).toBe("5.000,00");
    } finally {
      await owner.dispose();
    }
  });
  test("sem sinal guarda o rascunho e envia quando a conexão volta", async ({ page, context }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await page.getByLabel("Valor (R$)").fill("77,00");
      await page.getByLabel("Descrição").fill("Pedreiro offline");
      await context.setOffline(true);
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page.getByText("Sem sinal. Despesa guardada neste aparelho")).toBeVisible();
      await expect(page.getByText("1 despesa aguardando sinal.")).toBeVisible();
      await expect(page.getByLabel("Valor (R$)")).toHaveValue("");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      await context.setOffline(false);
      await expect(page.getByText("Enviadas.", { exact: true })).toBeVisible();
      await page.goto(`/obras/${workId}/despesas`);
      await expect(page.getByRole("link", { name: "Pedreiro offline" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });
  test("rascunho rejeitado pelo servidor não trava a fila e pode ser descartado", async ({ page, context }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `Obra E2E ${randomUUID()}`);
      await page.goto(`/obras/${workId}/despesas/nova`);
      await expandExpenseOptions(page);
      await context.setOffline(true);
      await page.getByLabel("Valor (R$)").fill("abc");
      await page.getByLabel("Descrição").fill("Rascunho quebrado");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page.getByText("1 despesa aguardando sinal.")).toBeVisible();
      await page.getByLabel("Valor (R$)").fill("10,00");
      await page.getByLabel("Descrição").fill("Rascunho bom");
      await page.getByRole("button", { name: "Salvar despesa" }).click();
      await expect(page.getByText("2 despesas aguardando sinal.")).toBeVisible();

      await context.setOffline(false);
      // O bom sai logo; o quebrado segue na fila com a tentativa contada e não trava o envio.
      await expect.poll(() => queuedAttempts(page, "Rascunho bom"), { timeout: 10_000 }).toBeNull();
      await expect.poll(() => queuedAttempts(page, "Rascunho quebrado"), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
      await expect(page.getByText("1 despesa aguardando sinal.")).toBeVisible();

      // Cada retorno de conexão ou da aba conta uma tentativa; na décima o rascunho vai para a lista de falhas.
      let attempts = (await queuedAttempts(page, "Rascunho quebrado")) ?? 0;
      while (attempts < 10) {
        await page.evaluate(() => window.dispatchEvent(new Event("online")));
        await expect.poll(() => queuedAttempts(page, "Rascunho quebrado"), { timeout: 10_000 }).toBeGreaterThan(attempts);
        attempts = (await queuedAttempts(page, "Rascunho quebrado")) ?? 0;
      }
      const failed = page.getByRole("region", { name: "Despesas que não foram enviadas" });
      await expect(failed.getByText(/Rascunho quebrado/)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      await failed.getByRole("button", { name: "Descartar" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Descartar" }).click();
      await expect(failed).toHaveCount(0);
      await page.goto(`/obras/${workId}/despesas`);
      await expect(page.getByRole("link", { name: "Rascunho bom" })).toBeVisible();
    } finally {
      await owner.dispose();
    }
  });
});
