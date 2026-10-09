import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

const nonceOf = (csp: string | undefined) => csp?.match(/script-src 'self' 'nonce-([^']+)' 'strict-dynamic'/)?.[1];

test("pages run only scripts with the per-request nonce and still hydrate", async ({ page }) => {
  test.skip(process.env.CONSTRULINK_E2E_PRODUCTION !== "1", "the CSP is enforced only in the production build");
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /Content Security Policy/i.test(message.text())) violations.push(message.text());
  });
  const owner = await createLocalE2EUser();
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
    const response = await page.goto(`/obras/${workId}/despesas`);
    expect(nonceOf(response?.headers()["content-security-policy"])).toBeTruthy();
    expect(violations).toEqual([]);

    // an inline script in the HTML without the nonce, as a reflected XSS would arrive, does not run
    await page.route("**/recuperar-senha", async (route) => {
      const original = await route.fetch();
      const body = (await original.text()).replace("</body>", "<script>window.__injected = true</script></body>");
      await route.fulfill({ response: original, body });
    });
    await page.goto("/recuperar-senha");
    expect(await page.evaluate(() => (window as { __injected?: boolean }).__injected === true)).toBe(false);
    // the browser reports the violation on the console a moment later
    await expect.poll(() => violations.some((text) => text.includes("script-src"))).toBe(true);
  } finally {
    await owner.dispose();
  }
});
