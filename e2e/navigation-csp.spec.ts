import { expect, test, type Page } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

const nonceOf = (csp: string | undefined) => csp?.match(/script-src 'self' 'nonce-([^']+)' 'strict-dynamic'/)?.[1];

function cspViolations(page: Page) {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /Content Security Policy/i.test(message.text())) violations.push(message.text());
  });
  return violations;
}

test("pages run only scripts with the per-request nonce and still hydrate", async ({ page, browser }) => {
  test.skip(process.env.CONSTRULINK_E2E_PRODUCTION !== "1", "the CSP is enforced only in the production build");
  const violations = cspViolations(page);
  const owner = await createLocalE2EUser();
  // page.route does not see navigations the service worker answers, so the injection gets a context without it
  const bare = await browser.newContext({ baseURL: test.info().project.use.baseURL, serviceWorkers: "block" });
  try {
    const nonces = new Set<string>();
    for (const path of ["/", "/entrar", "/cadastrar", "/recuperar-senha", "/rota-que-nao-existe"]) {
      const response = await page.goto(path);
      const nonce = nonceOf(response?.headers()["content-security-policy"]);
      expect(nonce, path).toBeTruthy();
      nonces.add(nonce!);
    }
    expect(nonces.size).toBe(5);

    // the "Nova obra" dialog only opens after hydration
    await signIn(page, owner.email, owner.password);
    const workId = await createWork(page, "Obra da CSP");
    // Owner settings and their form actions must hydrate under the nonce CSP.
    await page.goto(`/obras/${workId}`);
    await page.locator("summary").filter({ hasText: "Ajustes da obra" }).click();
    await expect(page.getByRole("heading", { name: "Ajustes da obra", exact: true })).toBeVisible();
    const rename = page.locator("form").filter({ has: page.locator("#work-name") });
    await rename.getByLabel("Nome", { exact: true }).fill("Obra da CSP editada");
    await rename.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Obra da CSP editada", exact: true, level: 1 })).toBeVisible();
    const response = await page.goto(`/obras/${workId}/despesas`);
    expect(nonceOf(response?.headers()["content-security-policy"])).toBeTruthy();
    // also covers the service worker registration, which 'strict-dynamic' would block without worker-src
    expect(violations).toEqual([]);

    // an inline script in the HTML without the nonce, as a reflected XSS would arrive, does not run
    const target = await bare.newPage();
    const blocked = cspViolations(target);
    let injected = false;
    await target.route("**/recuperar-senha", async (route) => {
      const original = await route.fetch();
      const html = await original.text();
      injected = html.includes("</body>");
      await route.fulfill({ response: original, body: html.replace("</body>", "<script>window.__injected = true</script></body>") });
    });
    await target.goto("/recuperar-senha");
    expect(injected).toBe(true);
    expect(await target.evaluate(() => (window as { __injected?: boolean }).__injected === true)).toBe(false);
    // the browser reports the violation on the console a moment later
    await expect.poll(() => blocked.some((text) => text.includes("script-src"))).toBe(true);
  } finally {
    await bare.close();
    await owner.dispose();
  }
});
