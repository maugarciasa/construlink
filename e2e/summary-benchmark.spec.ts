import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

test("summary latency by role", async ({ page, browser }) => {
  test.skip(process.env.CONSTRULINK_SUMMARY_BENCHMARK !== "1", "opt-in role measurement");
  test.setTimeout(300_000);
  const owner = await createLocalE2EUser();
  const launcher = await createLocalE2EUser();
  const guestContext = await browser.newContext();
  const measurements: Record<string, number[]> = { owner: [], launcher: [] };
  try {
    await signIn(page, owner.email, owner.password);
    const workId = await createWork(page, "Obra benchmark por papel");
    const invite = await owner.client.from("work_invites").insert({ work_id: workId, role: "launcher" }).select("token").single();
    if (invite.error) throw invite.error;
    const accepted = await launcher.client.rpc("accept_work_invite", { p_token: invite.data.token });
    if (accepted.error) throw accepted.error;
    const guest = await guestContext.newPage();
    await signIn(guest, launcher.email, launcher.password);
    for (const [role, target] of [["owner", page], ["launcher", guest]] as const) {
      for (let i = 0; i < 35; i++) {
        await target.goto("/obras");
        await expect(target.getByRole("heading", { level: 1, name: "Suas obras", exact: true })).toBeVisible();
        await target.waitForLoadState("networkidle");
        await target.evaluate(() => {
          performance.clearMeasures();
          let start = 0;
          document.addEventListener("click", () => { start = performance.now(); }, { once: true, capture: true });
          const observer = new MutationObserver(() => {
            if (!start || document.querySelector("h1")?.textContent !== "Obra benchmark por papel") return;
            observer.disconnect();
            requestAnimationFrame(() => performance.measure("summary-content", { start, end: performance.now() }));
          });
          observer.observe(document.body, { subtree: true, childList: true });
        });
        await target.getByRole("link", { name: "Abrir", exact: true }).click();
        await expect(target.getByRole("heading", { level: 1, name: "Obra benchmark por papel", exact: true })).toBeVisible();
        await target.waitForFunction(() => performance.getEntriesByName("summary-content").length > 0);
        const elapsed = await target.evaluate(() => performance.getEntriesByName("summary-content")[0].duration);
        if (i >= 5) measurements[role].push(elapsed);
      }
    }
    const summary = Object.fromEntries(Object.entries(measurements).map(([role, values]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return [role, { samples: sorted.length, median: sorted[15], p95: sorted[28] }];
    }));
    console.log(JSON.stringify(summary));
    if (process.env.CONSTRULINK_SUMMARY_MEASUREMENTS) writeFileSync(process.env.CONSTRULINK_SUMMARY_MEASUREMENTS, JSON.stringify({ summary, measurements }, null, 2));
  } finally {
    await guestContext.close();
    await launcher.dispose();
    await owner.dispose();
  }
});
