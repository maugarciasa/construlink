import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, waitForPrivateHydration } from "./helpers";

test.describe("navegação mobile com uma mão", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("abre pelo rodapé, mantém o painel acessível e devolve foco ao fechar", async ({ page }, testInfo) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Obra mobile");
      await page.goto("/obras");
      await waitForPrivateHydration(page);
      const bar = page.getByRole("navigation", { name: "Navegação inferior móvel" });
      const more = bar.getByRole("button", { name: "Mais opções de navegação" });
      const drawer = page.getByRole("dialog", { name: "Navegação principal" });
      const close = drawer.getByRole("button", { name: "Fechar navegação" });

      await more.tap();
      await expect(drawer).toBeVisible();
      await expect(more).toHaveAttribute("aria-expanded", "true");
      await expect(drawer.getByRole("link", { name: "Obras", exact: true })).toBeFocused();
      await expect(page.locator("body")).toHaveCSS("overflow", "hidden");

      for (const viewport of [{ width: 320, height: 568 }, { width: 430, height: 932 }, { width: 667, height: 375 }]) {
        await page.setViewportSize(viewport);
        for (const theme of ["light", "dark"]) {
          await page.locator("html").evaluate((html, value) => html.setAttribute("data-theme", value), theme);
          await expect(drawer).toBeInViewport();
          await expect(async () => {
            const box = (await drawer.boundingBox())!;
            expect(box.width).toBeLessThanOrEqual(viewport.width);
            expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThanOrEqual(1);
          }).toPass();
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
          await expect(close).toBeInViewport();
          // measured until the drawer settles: mid-animation boxes come out a sub-pixel short
          await expect(async () => {
            const target = (await close.boundingBox())!;
            expect(target.width).toBeGreaterThanOrEqual(44);
            expect(target.height).toBeGreaterThanOrEqual(44);
          }).toPass();
          expect(await close.evaluate((button) => {
            const rect = button.getBoundingClientRect();
            return button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
          })).toBe(true);
          if (viewport.width === 430) {
            await page.screenshot({ path: testInfo.outputPath(`menu-mobile-${theme}.png`), animations: "disabled" });
          }
        }
      }

      await close.tap();
      await expect(drawer).not.toBeVisible();
      await expect(more).toHaveAttribute("aria-expanded", "false");
      await expect(more).toBeFocused();
      await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");

      // o cabeçalho não tem mais menu: o "Mais" do rodapé é a única entrada, também pelo teclado
      await expect(page.getByRole("button", { name: "Abrir navegação" })).toHaveCount(0);
      await more.focus();
      await page.keyboard.press("Enter");
      await expect(more).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
      await expect(drawer).not.toBeVisible();
      await expect(more).toBeFocused();
      await expect(more).toHaveAttribute("aria-expanded", "false");

      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await more.tap();
      await expect(drawer).toHaveCSS("transition-duration", "0s");
      if (testInfo.project.use.browserName !== "webkit") {
        const media = await page.context().newCDPSession(page);
        await media.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
        await expect(drawer).toHaveCSS("backdrop-filter", "none");
        await expect(bar).toHaveCSS("backdrop-filter", "none");
        await media.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-contrast", value: "more" }] });
        await expect(drawer).toHaveCSS("border-top-color", "rgb(244, 244, 244)");
        await expect(bar).toHaveCSS("backdrop-filter", "none");
        await media.detach();
      }
      await page.mouse.click(5, 5);
      await expect(drawer).not.toBeVisible();
      await expect(more).toBeFocused();

      await more.tap();
      await drawer.getByRole("link", { name: "Obra mobile" }).tap();
      await expect(page).toHaveURL(`/obras/${workId}`);
      await expect(drawer).not.toBeVisible();
      const workMore = bar.getByRole("button", { name: "Mais seções da obra" });
      await workMore.tap();
      await expect(drawer).toBeVisible();
      const reports = drawer.getByRole("link", { name: "Relatórios" });
      await reports.scrollIntoViewIfNeeded();
      await expect(reports).toBeInViewport();
      await page.setViewportSize({ width: 1024, height: 768 });
      await expect(drawer).not.toBeVisible();
      await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
    } finally {
      await owner.dispose();
    }
  });
});
