import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { createLocalE2EUser } from "./local-supabase";
import { createWork, signIn } from "./helpers";

// Other work on this machine (CI runners, builds) inflates every timing and reads as a regression, so sample only when the CPU is mostly free.
async function waitForFreeCpu(deadline: number) {
  const read = () => cpus().reduce((sum, { times }) => ({ idle: sum.idle + times.idle, total: sum.total + Object.values(times).reduce((a, b) => a + b, 0) }), { idle: 0, total: 0 });
  for (;;) {
    const before = read();
    await sleep(500);
    const after = read();
    const busy = 1 - (after.idle - before.idle) / (after.total - before.total);
    // Idle here reads about 4% (p90 12%); a single two-core build adds 17% and already skews the p95.
    if (busy < 0.15) return;
    if (Date.now() > deadline) throw new Error(`Machine too busy to benchmark (CPU at ${Math.round(busy * 100)}%). Not a regression: free the machine and run the gate again.`);
  }
}

test("navigation latency benchmark", async ({ page }, testInfo) => {
  test.skip(process.env.CONSTRULINK_NAVIGATION_BENCHMARK !== "1", "opt-in measurement, not a CI timing assertion");
  test.setTimeout(1_800_000);
  const deadline = Date.now() + 1_200_000;
  page.setDefaultTimeout(10_000);
  const owner = await createLocalE2EUser();
  const measurements: Record<string, { content: number[]; feedback: number[] }> = {};
  try {
    await signIn(page, owner.email, owner.password);
    const workId = await createWork(page, "Obra benchmark");
    for (const label of ["Resumo", "Despesas", "Orçamento", "Categorias", "Nova despesa"]) {
      measurements[label] = { content: [], feedback: [] };
      for (let i = 0; i < 35; i++) {
        await page.goto(label === "Resumo" ? "/obras" : `/obras/${workId}`);
        await expect(page.getByRole("heading", { level: 1, name: label === "Resumo" ? "Suas obras" : "Obra benchmark", exact: true })).toBeVisible();
        // Benchmark only: allow automatic prefetch to settle before measuring.
        await page.waitForLoadState("networkidle");
        await waitForFreeCpu(deadline);
        await page.evaluate((heading) => {
          performance.clearMeasures();
          let start = 0;
          let feedback = false;
          document.addEventListener("click", () => { start = performance.now(); }, { once: true, capture: true });
          const observer = new MutationObserver(() => {
            if (!start) return;
            if (!feedback && document.querySelector('[role="status"][aria-busy="true"]')) {
              performance.measure("navigation-feedback", { start, end: performance.now() });
              feedback = true;
            }
            if (document.querySelector("h1")?.textContent === heading) {
              observer.disconnect();
              requestAnimationFrame(() => {
                performance.measure("navigation-content", { start, end: performance.now() });
              });
            }
          });
          observer.observe(document.body, { subtree: true, childList: true });
        }, label === "Resumo" ? "Obra benchmark" : label);
        await page.getByRole("link", { name: label === "Resumo" ? "Abrir" : label, exact: true }).click();
        await expect(page.getByRole("heading", { name: label === "Resumo" ? "Obra benchmark" : label, exact: true, level: 1 })).toBeVisible();
        await page.waitForFunction(() => performance.getEntriesByName("navigation-content").length > 0, undefined, { timeout: 10_000 });
        const measured = await page.evaluate(() => ({
          content: performance.getEntriesByName("navigation-content")[0].duration,
          feedback: performance.getEntriesByName("navigation-feedback")[0]?.duration,
        }));
        if (i >= 5) {
          measurements[label].content.push(measured.content);
          if (measured.feedback !== undefined) measurements[label].feedback.push(measured.feedback);
        }
      }
      console.log(`Completed ${label}: ${measurements[label].content.length} samples`);
    }
    const stats = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return { samples: sorted.length, median: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.ceil(sorted.length * 0.95) - 1] };
    };
    const summary = Object.fromEntries(Object.entries(measurements).map(([route, values]) => [route, { content: stats(values.content), feedback: stats(values.feedback) }]));
    console.log(JSON.stringify(summary));
    if (process.env.CONSTRULINK_NAVIGATION_MEASUREMENTS) {
      writeFileSync(process.env.CONSTRULINK_NAVIGATION_MEASUREMENTS, JSON.stringify({ summary, measurements }, null, 2));
    }
    await testInfo.attach("navigation-measurements", { body: JSON.stringify({ summary, measurements }, null, 2), contentType: "application/json" });
  } finally {
    await owner.dispose();
  }
});
