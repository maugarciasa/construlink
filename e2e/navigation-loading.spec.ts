import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test("navigation gives feedback while the dynamic response is held", async ({ page }) => {
  test.skip(process.env.CONSTRULINK_E2E_PRODUCTION !== "1", "requires the production prefetch runner");
  const owner = await createLocalE2EUser();
  try {
    await signIn(page, owner.email, owner.password);
    const workId = await createWork(page, "Navegação controlada");
    for (const [label, segment] of [["Abrir", ""], ["Despesas", "despesas"], ["Orçamento", "orcamento"], ["Categorias", "categorias"], ["Nova despesa", "despesas/nova"]]) {
      const destination = `/obras/${workId}${segment ? `/${segment}` : ""}`;
      // Reload the source, so each case starts with a fresh client router cache.
      const prefetched = page.waitForResponse((r) => new URL(r.url()).pathname === destination && r.request().headers()["next-router-prefetch"] === "1");
      await page.goto(segment ? `/obras/${workId}` : "/obras");
      // o Next só faz prefetch de link visível; com os links da obra, Categorias fica abaixo da dobra em 720 px
      await page.getByRole("link", { name: label, exact: true }).first().scrollIntoViewIfNeeded();
      await prefetched;
      let release!: () => void;
      const held = new Promise<void>((resolve) => { release = resolve; });
      await page.route(`**${destination}?*`, async (route) => {
        if (!route.request().headers()["next-router-prefetch"]) await held;
        await route.continue();
      });
      try {
        await page.getByRole("link", { name: label, exact: true }).click();
        // pages keep other live regions mounted (empty until they have news): pick the loading one
        const loading = page.getByRole("status").filter({ hasText: "Carregando" });
        await expect(loading).toContainText("Carregando");
        await expect(loading.locator(".skeleton").first()).toBeVisible();
        await expect(page.getByRole("link", { name: "Construlink, início", exact: true }).first()).toBeEnabled();
      } finally {
        release();
      }
      await expect(page.getByRole("heading", { name: label === "Abrir" ? "Navegação controlada" : label, exact: true })).toBeVisible();
      await expect(page.getByRole("status").filter({ hasText: "Carregando" })).toHaveCount(0);
      await page.unrouteAll({ behavior: "wait" });
    }
  } finally {
    await owner.dispose();
  }
});
