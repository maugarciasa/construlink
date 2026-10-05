import { expect, test } from "@playwright/test";

test("a página inicial abre com estado de configuração controlado", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Construlink, início" })).toBeVisible();
  const configurationAlert = page.locator("main").getByRole("alert");
  if (process.env.CONSTRULINK_E2E_CONFIG === "valid") {
    await expect(page.getByText("Aplicação pronta para configurar sua primeira obra.")).toBeVisible();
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
    expect(headers["permissions-policy"]).toBe("camera=(self), microphone=(), geolocation=()");
    expect(headers["content-security-policy-report-only"]).toBeDefined();
    expect(headers["content-security-policy-report-only"]).toContain("frame-ancestors 'none'");
  }
});

