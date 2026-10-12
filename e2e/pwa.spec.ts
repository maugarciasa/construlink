import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn, openMobileNavigation } from "./helpers";

test.describe("PWA privacy boundary", () => {
  test("shows install action only after browser offers its native prompt", async ({ page }) => {
    await page.goto("/");
    await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration("/"))?.active))).toBe(true);
    await expect(page.getByRole("button", { name: "Instalar app" })).toHaveCount(0);
    await page.evaluate(() => {
      const event = new Event("beforeinstallprompt", { cancelable: true });
      Object.defineProperties(event, {
        prompt: { value: async () => { (window as Window & { __installPrompted?: boolean }).__installPrompted = true; } },
        userChoice: { value: Promise.resolve({ outcome: "accepted", platform: "test" }) },
      });
      window.dispatchEvent(event);
    });
    const install = page.getByRole("button", { name: "Instalar app" });
    await expect(install).toBeVisible();
    await install.click();
    await expect.poll(() => page.evaluate(() => (window as Window & { __installPrompted?: boolean }).__installPrompted)).toBe(true);
  });

  test("opens a generic shell offline without caching page navigations", async ({ page }) => {
    await page.goto("/");
    await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration("/"))?.active))).toBe(true);
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
    const manifestResponse = await page.request.get("/manifest.webmanifest");
    expect(manifestResponse.ok()).toBe(true);
    expect(await manifestResponse.json()).toMatchObject({ display: "standalone", theme_color: "#0071e3" });
    for (const icon of ["/icons/icon-180.png", "/icons/icon-192.png", "/icons/icon-512.png"]) {
      expect((await page.request.get(icon)).ok()).toBe(true);
    }

    const cachedPaths = await page.evaluate(async () => {
      const names = await caches.keys();
      const paths: string[] = [];
      for (const name of names) {
        const cache = await caches.open(name);
        paths.push(...(await cache.keys()).map((request) => new URL(request.url).pathname));
      }
      return paths;
    });
    expect(cachedPaths).toContain("/offline.html");
    expect(cachedPaths).not.toContain("/");

    await page.context().setOffline(true);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Sem conexão" })).toBeVisible();
  });

  test("does not show private financial page offline and real logout clears only the shell cache", async ({ page }) => {
    test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e sessão Auth real");
    const owner = await createLocalE2EUser();
    try {
      await page.goto("/");
      await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration("/"))?.active))).toBe(true);
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, `PWA privada ${randomUUID()}`);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);

      await page.goto(`/obras/${workId}/despesas`);
      await expect(page.getByRole("heading", { name: "Despesas", exact: true })).toBeVisible();
      await expect.poll(() => page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration("/");
        return Boolean(registration?.active && navigator.serviceWorker.controller);
      })).toBe(true);
      await expect.poll(() => page.evaluate(async () => {
        const names = await caches.keys();
        for (const name of names.filter((value) => value.startsWith("construlink-shell-"))) {
          const cache = await caches.open(name);
          if (await cache.match("/offline.html")) return true;
        }
        return false;
      })).toBe(true);

      const privateUrl = page.url();
      await page.context().setOffline(true);
      await page.goto(privateUrl, { waitUntil: "commit" });
      await expect(page.getByRole("heading", { name: "Sem conexão" })).toBeVisible();
      await expect(page.getByText(/PWA privada/)).toHaveCount(0);
      const cachedPaths = await page.evaluate(async () => {
        const names = await caches.keys();
        const paths: string[] = [];
        for (const name of names) {
          const cache = await caches.open(name);
          paths.push(...(await cache.keys()).map((request) => new URL(request.url).pathname));
        }
        return paths;
      });
      expect(cachedPaths).toEqual(expect.arrayContaining(["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png"]));
      expect(cachedPaths.some((path) => path.includes("despesas") || path.includes("orcamento"))).toBe(false);

      await page.context().setOffline(false);
      await page.goto(privateUrl);
      await openMobileNavigation(page);
      await page.getByRole("button", { name: "Sair" }).click();
      await expect(page).toHaveURL(/\/entrar$/);
      await expect.poll(() => page.evaluate(async () => {
        const paths: string[] = [];
        for (const name of (await caches.keys()).filter((key) => key.startsWith("construlink-shell-"))) {
          paths.push(...(await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname));
        }
        return paths.some((path) => /obras|despesas|orcamento/.test(path));
      })).toBe(false);
      await expect.poll(() => page.evaluate(async () => (await (await caches.open("construlink-shell-v2")).match("/offline.html")) !== undefined)).toBe(true);
    } finally {
      await owner.dispose();
    }
  });
});
