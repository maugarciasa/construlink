import { expect, test } from "@playwright/test";

// Installed auth-js wraps every fetch rejection as AuthRetryableFetchError ({error}).
// Its result.ok read is outside that fetch catch; a throwing response getter therefore
// becomes a genuine non-AuthError SDK rejection, rethrown by signIn/signUp to the form.
// Synthetic browser-only response: no Auth request, production hook or CSP change.
for (const mode of ["login", "signup"] as const) {
  test(mode + " SDK rejection recovers pending and allows retry", async ({ page }) => {
    await page.addInitScript(() => {
      const originalFetch = window.fetch.bind(window);
      let failures = 0;
      window.fetch = async (...args) => {
        const url = String(args[0] instanceof Request ? args[0].url : args[0]);
        if (/\/auth\/v1\/(token|signup)(?:\?|$)/.test(url)) {
          const response = new Response("{}", { status: 200 });
          Object.defineProperty(response, "ok", {
            get() {
              document.documentElement.dataset.authFailureCount = String(++failures);
              throw new Error("frontend-premium exceptional response inspection");
            },
          });
          return response;
        }
        return originalFetch(...args);
      };
    });
    await page.goto("/entrar");
    if (mode === "signup") await page.getByRole("tab", { name: "Criar conta", exact: true }).click();
    const email = page.getByLabel("E-mail", { exact: true });
    const password = mode === "signup" ? page.getByLabel("Senha (mínimo 12 caracteres)") : page.getByLabel("Senha", { exact: true });
    await email.fill("task1-rejection@example.com");
    await password.fill("test-secret123");
    if (mode === "signup") await page.getByLabel("Confirmar senha", { exact: true }).fill("test-secret123");
    const form = page.locator("form").filter({ has: email });
    const alert = form.getByRole("alert");
    const catchMessage = mode === "login" ? "Não foi possível entrar. Tente novamente." : "Não foi possível criar a conta. Tente novamente.";
    const submit = form.getByRole("button", { name: mode === "login" ? "Entrar" : "Criar minha conta", exact: true });
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect(alert).toHaveText(catchMessage);
    await expect(submit).toBeEnabled();
    await expect(email).toHaveValue("task1-rejection@example.com");
    await expect(password).toHaveValue("test-secret123");
    await expect(form.locator('[aria-invalid="true"]')).toHaveCount(0);
    if (mode === "signup") await expect(form.getByLabel("Confirmar senha", { exact: true })).toHaveValue("test-secret123");
    await expect(page.locator("html")).toHaveAttribute("data-auth-failure-count", "1");
    await submit.click();
    await expect(submit).toBeEnabled();
    await expect(page.locator("html")).toHaveAttribute("data-auth-failure-count", "2");
    await expect(alert).toHaveText(catchMessage);
    await expect(email).toHaveValue("task1-rejection@example.com");
    await expect(password).toHaveValue("test-secret123");
    await expect(form.locator('[aria-invalid="true"]')).toHaveCount(0);
  });
}
