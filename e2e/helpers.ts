import { devices, expect, test, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";

/** Keep secondary users on the same device profile as the mobile gate. */
export function secondaryContext(browser: Browser, options: BrowserContextOptions = {}) {
  const project = test.info().project.name;
  const device = project === "mobile-webkit" ? devices["iPhone 13"] : devices["Pixel 7"];
  return browser.newContext({ ...(project.startsWith("mobile-") ? device : {}), ...options });
}

/** ThemeSwitch's mount effect synchronizes the two SSR theme-color values. */
export async function waitForPrivateHydration(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const colors = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')).map(meta => meta.content);
    return colors.length === 2 && colors[0] === colors[1];
  }), { timeout: 15_000 }).toBe(true);
}

export async function openMobileNavigation(page: Page) {
  const more = page.getByRole("button", { name: /^Mais (seções da obra|opções de navegação)$/ });
  if (!(await more.isVisible())) return;
  const drawer = page.getByRole("dialog", { name: "Navegação principal" });
  await expect(async () => {
    if (!(await drawer.isVisible())) await more.click();
    await expect(drawer).toBeVisible();
  }).toPass();
}

/** Use the actual navigation entry point on either desktop or phone. */
export async function navigateSection(page: Page, name: string) {
  const link = page.getByRole("link", { name, exact: true }).filter({ visible: true }).first();
  if (await link.count() === 0) {
    await openMobileNavigation(page);
  }
  await link.click();
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

/** Creates a work through the "Nova obra" dialog and returns its id. */
export async function createWork(page: Page, name: string) {
  // The first private route can still be compiling after Auth has accepted the login.
  await expect(page).toHaveURL(/\/obras$/, { timeout: 15_000 });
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
  for (const label of ["Chave e fotos da nota", "Fornecedor e observação"]) {
    const summary = page.locator("summary", { hasText: label });
    await expect(summary).toBeVisible();
    if (await summary.locator("..").getAttribute("open") === null) {
      await summary.click();
    }
  }
}
