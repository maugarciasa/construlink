import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createLocalE2EUser } from "./local-supabase";

const widths = [360, 390, 768, 1024, 1280, 1440] as const;
const screenshotDirectory = join(
  process.cwd(),
  ".superpowers/sdd/2026-09-28-construlink-implementation/design-review",
);

async function signIn(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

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
      await expect(page.getByRole("heading", { name: "Sua primeira obra" })).toBeVisible();
      await page.getByLabel("Nome da obra").fill("Obra visual local");
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: "Obra visual local" })).toBeVisible();
      const workId = new URL(page.url()).pathname.split("/").at(-1)!;

      await page.goto("/obras");
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Ir para conteúdo" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("main")).toBeFocused();
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });

      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        for (const theme of ["light", "dark"] as const) {
          const themeSwitch = page.getByRole("switch", { name: "Tema escuro" });
          if ((await themeSwitch.getAttribute("aria-checked")) !== String(theme === "dark")) {
            await themeSwitch.click();
          }
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          await expect(page.locator("body")).toHaveCSS("background-color", theme === "light" ? "rgb(244, 246, 242)" : "rgb(16, 24, 21)");
          const contrast = await readThemeContrast(page);
          expect(contrast.textOnCanvas).toBeGreaterThanOrEqual(4.5);
          expect(contrast.mutedOnSurface).toBeGreaterThanOrEqual(4.5);
          expect(contrast.whiteOnAction).toBeGreaterThanOrEqual(4.5);
          expect(contrast.focusOnCanvas).toBeGreaterThanOrEqual(3);
          expect(contrast.lineOnSurface).toBeGreaterThanOrEqual(3);
          expect(contrast.lineOnCanvas).toBeGreaterThanOrEqual(3);
          const overflowing = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
          expect(overflowing, `${theme} theme at ${width}px must not overflow horizontally`).toBe(false);
          await page.screenshot({
            path: join(screenshotDirectory, `${theme}-${width}.png`),
            fullPage: true,
            animations: "disabled",
          });
        }
      }

      await page.goto(`/configuracoes?workId=${workId}`);
      const stagesSection = page.locator("section").filter({ has: page.getByRole("heading", { name: "Etapas" }) });
      await stagesSection.getByRole("button", { name: "Arquivar etapa" }).first().click();
      const archivedDetails = stagesSection.locator("details");
      await expect(archivedDetails).toBeVisible();
      await archivedDetails.locator("summary").click();
      const archivedLabel = archivedDetails.locator("p.text-slate-500").first();
      await expect(archivedLabel).toContainText("arquivado");
      for (const theme of ["light", "dark"] as const) {
        const themeSwitch = page.getByRole("switch", { name: "Tema escuro" });
        if ((await themeSwitch.getAttribute("aria-checked")) !== String(theme === "dark")) {
          await themeSwitch.click();
        }
        const archivedColors = await archivedLabel.evaluate((node) => {
          function tokenColor(name: string): string {
            const token = document.createElement("span");
            token.style.color = `var(--${name})`;
            document.body.append(token);
            const value = getComputedStyle(token).color;
            token.remove();
            return value;
          }
          return { foreground: getComputedStyle(node).color, muted: tokenColor("muted") };
        });
        expect(archivedColors.foreground, `${theme} archived classification text`).toBe(archivedColors.muted);
        expect((await readThemeContrast(page)).mutedOnSurface).toBeGreaterThanOrEqual(4.5);
      }

      // Playwright controls CSS viewport, not the browser chrome zoom control.
      // 720 CSS px is the reflow width of a 1440 px viewport at 200% zoom.
      await page.setViewportSize({ width: 720, height: 450 });
      const overflowingAt200Percent = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflowingAt200Percent, "200% equivalent viewport must reflow without horizontal overflow").toBe(false);
      await expect(page.getByRole("button", { name: "Abrir navegação" })).toBeVisible();

      await page.setViewportSize({ width: 390, height: 844 });
      const menu = page.getByRole("button", { name: "Abrir navegação" });
      await menu.focus();
      await page.keyboard.press("Enter");
      const drawer = page.getByRole("dialog", { name: "Navegação principal" });
      await expect(drawer).toBeVisible();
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
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Ir para conteúdo" })).toBeFocused();

      await page.evaluate(() => localStorage.setItem("construlink-theme", "dark"));
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await expect(page.getByRole("switch", { name: "Tema escuro" })).toHaveAttribute("aria-checked", "true");
    } finally {
      await owner.dispose();
    }
  });
});
