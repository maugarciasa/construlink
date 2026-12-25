import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

const widths = [360, 390, 768, 1024, 1280, 1440] as const;
const screenshotDirectory = join(
  process.cwd(),
  ".superpowers/sdd/2026-09-28-construlink-implementation/design-review",
);

async function readThemeContrast(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    function tokenColor(name: string): [number, number, number] {
      const node = document.createElement("span");
      node.style.color = `var(--${name})`;
      document.body.append(node);
      const value = getComputedStyle(node).color;
      node.remove();
      const channels = value.match(/[\d.]+/g)?.map(Number);
      if (!channels || channels.length < 3) throw new Error(`Could not parse --${name}.`);
      return channels.slice(0, 3) as [number, number, number];
    }

    function luminance(color: [number, number, number]) {
      const channels = color.map((channel) => {
        const srgb = channel / 255;
        return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    }

    function contrast(first: [number, number, number], second: [number, number, number]) {
      const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
      return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
    }

    const white: [number, number, number] = [255, 255, 255];
    return {
      textOnCanvas: contrast(tokenColor("text"), tokenColor("canvas")),
      mutedOnSurface: contrast(tokenColor("muted"), tokenColor("surface")),
      whiteOnAction: contrast(white, tokenColor("action")),
      focusOnCanvas: contrast(tokenColor("focus"), tokenColor("canvas")),
      lineOnSurface: contrast(tokenColor("line"), tokenColor("surface")),
      lineOnCanvas: contrast(tokenColor("line"), tokenColor("canvas")),
      inputBorderOnSurface: contrast(tokenColor("input-border"), tokenColor("surface")),
      inputBorderOnCanvas: contrast(tokenColor("input-border"), tokenColor("canvas")),
    };
  });
}

test.describe("design system responsivo e acessível", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");

  test("skip link, tema persistente, navegação móvel, zoom e quatro larguras", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      mkdirSync(screenshotDirectory, { recursive: true });
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Obra visual local");

      await page.goto("/obras");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Ir para conteúdo" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("main")).toBeFocused();
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });

      for (const width of widths) {
        for (const theme of ["light", "dark"] as const) {
          // o botão de tema só existe no computador; no celular a escolha fica em Minha conta
          await page.setViewportSize({ width: 1440, height: 900 });
          const themeSwitch = page.getByRole("switch", { name: "Tema escuro" });
          if ((await themeSwitch.getAttribute("aria-checked")) !== String(theme === "dark")) {
            await themeSwitch.click();
          }
          await page.setViewportSize({ width, height: 900 });
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          await expect(page.locator("body")).toHaveCSS("background-color", theme === "light" ? "rgb(244, 244, 244)" : "rgb(27, 38, 49)");
          const contrast = await readThemeContrast(page);
          expect(contrast.textOnCanvas).toBeGreaterThanOrEqual(4.5);
          expect(contrast.mutedOnSurface).toBeGreaterThanOrEqual(4.5);
          expect(contrast.whiteOnAction).toBeGreaterThanOrEqual(4.5);
          expect(contrast.focusOnCanvas).toBeGreaterThanOrEqual(3);
          expect(contrast.lineOnSurface).toBeGreaterThanOrEqual(1.2);
          // WCAG 1.4.11: the boundary that identifies a form control needs 3:1.
          expect(contrast.inputBorderOnSurface).toBeGreaterThanOrEqual(3);
          expect(contrast.inputBorderOnCanvas).toBeGreaterThanOrEqual(3);
          const overflowing = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
          expect(overflowing, `${theme} theme at ${width}px must not overflow horizontally`).toBe(false);
          await page.screenshot({
            path: join(screenshotDirectory, `${theme}-${width}.png`),
            fullPage: true,
            animations: "disabled",
          });
        }
      }

      // Playwright controls CSS viewport, not the browser chrome zoom control.
      // 720 CSS px is the reflow width of a 1440 px viewport at 200% zoom.
      await page.setViewportSize({ width: 720, height: 450 });
      const overflowingAt200Percent = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflowingAt200Percent, "200% equivalent viewport must reflow without horizontal overflow").toBe(false);
      await expect(page.getByRole("button", { name: "Mais opções de navegação" })).toBeVisible();

      // formulário de despesa no celular: sem rolagem lateral e chips de categoria com alvo de 44px
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(`/obras/${workId}/despesas/nova`);
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
      const categoryGroup = page.getByRole("group", { name: "Categoria" });
      await expect(categoryGroup).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
      for (const chip of await categoryGroup.locator("label").all()) {
        expect((await chip.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await page.goto("/obras");

      await page.setViewportSize({ width: 390, height: 844 });
      const menu = page.getByRole("button", { name: "Mais opções de navegação" });
      const drawer = page.getByRole("dialog", { name: "Navegação principal" });
      // o Enter se perde se chegar antes da hidratação: repete até o painel abrir, sem repetir com ele aberto
      await expect(async () => {
        if (!(await drawer.isVisible())) {
          await menu.focus();
          await page.keyboard.press("Enter");
        }
        await expect(drawer).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
      await expect(drawer.getByRole("link", { name: "Obras" })).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(drawer.getByRole("button", { name: "Fechar navegação" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(drawer.getByRole("link", { name: "Obras" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(drawer).not.toBeVisible();
      await expect(menu).toBeFocused();

      await page.emulateMedia({ reducedMotion: "reduce" });
      const skeletonMotionDuration = await page.evaluate(() => {
        const skeleton = document.createElement("span");
        skeleton.className = "skeleton";
        document.body.append(skeleton);
        const duration = Number.parseFloat(getComputedStyle(skeleton).animationDuration);
        skeleton.remove();
        return duration;
      });
      expect(skeletonMotionDuration).toBeLessThan(0.001);
      await page.reload();
      // the reduced-motion reset clears transforms; the skip link must stay hidden until focused
      await expect(page.getByRole("link", { name: "Ir para conteúdo" })).not.toBeInViewport();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Ir para conteúdo" })).toBeFocused();
      await expect(page.getByRole("link", { name: "Ir para conteúdo" })).toBeInViewport();

      await page.evaluate(() => localStorage.setItem("construlink-theme", "dark"));
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(page.getByRole("switch", { name: "Tema escuro" })).toHaveAttribute("aria-checked", "true");
    } finally {
      await owner.dispose();
    }
  });
});
