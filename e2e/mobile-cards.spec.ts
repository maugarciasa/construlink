import { expect, test } from "@playwright/test";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test.describe("cartões no celular", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("o cartão inteiro abre a despesa e a ação dentro dele continua tocável", async ({ page }) => {
    const owner = await createLocalE2EUser();
    try {
      await signIn(page, owner.email, owner.password);
      const workId = await createWork(page, "Obra cartões");
      const category = await owner.client.from("categories").select("id").eq("work_id", workId).limit(1).single();
      if (category.error) throw category.error;
      const inserted = await owner.client.from("expenses").insert({
        owner_id: owner.id, work_id: workId, category_id: category.data.id, amount_cents: 4500, description: "Areia", paid: false, due_on: "2099-01-01",
      }).select("id").single();
      if (inserted.error) throw inserted.error;

      // obra com nome curto: o cartão da lista de obras também abre pelo toque fora do título
      await page.goto("/obras");
      const workCard = page.locator(".ui-card", { has: page.getByRole("link", { name: "Obra cartões" }) });
      await workCard.scrollIntoViewIfNeeded();
      await expect(workCard).toBeVisible();
      const cardBox = (await workCard.boundingBox())!;
      await page.touchscreen.tap(cardBox.x + cardBox.width - 12, cardBox.y + cardBox.height / 2);
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}$`));

      await page.goto(`/obras/${workId}/despesas`);
      const row = page.locator(".data-table tbody tr", { hasText: "Areia" });
      await row.scrollIntoViewIfNeeded();
      await expect(row).toBeVisible();
      const box = (await row.boundingBox())!;
      // toque na borda direita do badge "A pagar", fora do texto do link e do botão
      const badge = (await row.locator(".payment-badge").boundingBox())!;
      await page.touchscreen.tap(box.x + box.width - 16, badge.y + badge.height / 2);
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas/${inserted.data.id}$`));

      await page.goto(`/obras/${workId}/despesas`);
      // o toque antes da hidratação faria o form enviar sem a server action
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: "Marcar como paga: Areia" }).tap();
      await expect(page.getByRole("button", { name: "Marcar como paga: Areia" })).toHaveCount(0);
      await expect(page.getByRole("status").filter({ hasText: "Areia marcada como paga." })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/obras/${workId}/despesas$`));
    } finally {
      await owner.dispose();
    }
  });
});
