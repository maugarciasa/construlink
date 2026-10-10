import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("mobile navigation can interrupt a pending page and keeps query filters", async ({ page }) => {
  test.skip(process.env.CONSTRULINK_E2E_PRODUCTION !== "1", "requires production prefetch");
  const owner = await createLocalE2EUser();
  let release = () => {};
  try {
    await signIn(page, owner.email, owner.password);
    const workId = await createWork(page, "Navegação móvel");
    const destination = `/obras/${workId}/despesas`;
    const prefetched = page.waitForResponse((r) => new URL(r.url()).pathname === destination && r.request().headers()["next-router-prefetch"] === "1");
    await page.goto(`/obras/${workId}`);
    await prefetched;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(`**${destination}?*`, async (route) => {
      if (!route.request().headers()["next-router-prefetch"]) await held;
      await route.continue();
    });
    const bar = page.getByRole("navigation", { name: "Navegação inferior móvel" });
    await bar.getByRole("link", { name: "Despesas", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Carregando" })).toBeVisible();
    await bar.getByRole("link", { name: "Orçamento", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Orçamento", exact: true })).toBeVisible();
    release();
    await page.unrouteAll({ behavior: "wait" });
    await expect(page).toHaveURL(new RegExp(`/obras/${workId}/orcamento$`));
    await expect(page.getByRole("heading", { name: "Orçamento", exact: true })).toBeVisible();
    await page.goto(`${destination}?mes=2026-01`);
    await expect(page.getByLabel("Mês", { exact: true })).toHaveValue("2026-01");
    await expect(page.getByRole("heading", { name: "Sem despesas", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Limpar", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${destination}$`));
    await expect(page.getByLabel("Mês", { exact: true })).toHaveValue("");
    await page.context().clearCookies();
    await page.goto(`/obras/${workId}/categorias`);
    await expect(page).toHaveURL(/\/entrar$/);
  } finally {
    release();
    await page.unrouteAll({ behavior: "wait" });
    await owner.dispose();
  }
});
