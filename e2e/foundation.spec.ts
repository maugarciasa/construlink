import { expect, test } from "@playwright/test";

test("a página inicial abre com estado de configuração controlado", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: /^Construlink.*início$/ })).toBeVisible();
  const configurationAlert = page.locator("main").getByRole("alert");
  if (process.env.CONSTRULINK_E2E_CONFIG === "valid") {
    await expect(page.getByRole("link", { name: "Acessar minha obra" })).toBeVisible();
    await expect(configurationAlert).toHaveCount(0);
  } else {
    await expect(configurationAlert).toContainText("Configuração do Supabase");
  }
});

test("cabeçalhos de segurança estão presentes em / e /entrar", async ({ request }) => {
  for (const path of ["/", "/entrar"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toBe("camera=(self), microphone=(self), geolocation=()");
    const production = process.env.CONSTRULINK_E2E_PRODUCTION === "1";
    const policyHeader = production ? "content-security-policy" : "content-security-policy-report-only";
    expect(headers[policyHeader]).toContain("frame-ancestors 'none'");
    expect(headers[production ? "content-security-policy-report-only" : "content-security-policy"]).toBeUndefined();
  }
});

