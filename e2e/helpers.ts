import { expect, type Page } from "@playwright/test";

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

/** Creates a work through the "Nova obra" dialog and returns its id. */
export async function createWork(page: Page, name: string) {
  await expect(page).toHaveURL(/\/obras$/);
  const field = page.getByLabel("Nome da obra");
  // the click is lost if it lands before hydration, so retry until the dialog opens
  await expect(async () => {
    await page.getByRole("button", { name: "Nova obra" }).click();
    await expect(field).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await field.fill(name);
  await page.getByRole("button", { name: "Criar obra" }).click();
  await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

/** Opens the optional tools explicitly, as a user would before supplying extra data. */
export async function expandExpenseOptions(page: Page) {
  for (const label of ["Foto, voz ou chave da nota", "Fornecedor e observação"]) {
    const summary = page.locator("summary", { hasText: label });
    await expect(summary).toBeVisible();
    if (await summary.locator("..").getAttribute("open") === null) {
      await summary.click();
    }
  }
}
