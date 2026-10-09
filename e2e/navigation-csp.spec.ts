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

    // an inline script without the nonce, as an XSS would inject, does not run
    const ran = await page.evaluate(async () => {
      const script = document.createElement("script");
      script.textContent = "window.__injected = true";
      document.body.append(script);
      await new Promise((resolve) => setTimeout(resolve, 100));
      return (window as { __injected?: boolean }).__injected === true;
    });
    expect(ran).toBe(false);
  } finally {
    await owner.dispose();
  }
});
