import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { createLocalE2EUser } from "./local-supabase";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

function clearProgressHistory(workId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workId)) {
    throw new Error("Refusing cleanup for an invalid progress fixture ID.");
  }
  const root = process.cwd();
  if (!readFileSync(resolve(root, "supabase/config.toml"), "utf8").includes('project_id = "construlink-local-20260928-a83d"')) {
    throw new Error("Refusing progress cleanup outside the isolated local Supabase project.");
  }
  const id = `'${workId}'::uuid`;
  const cleanup = `DO $cleanup$ BEGIN
    ALTER TABLE public.construction_photo_details DISABLE TRIGGER construction_photo_details_immutable;
    ALTER TABLE public.construction_occurrence_resolutions DISABLE TRIGGER construction_occurrence_resolutions_immutable;
    ALTER TABLE public.construction_journal_entries DISABLE TRIGGER construction_journal_entries_immutable;
    ALTER TABLE public.stage_progress_revisions DISABLE TRIGGER stage_progress_revisions_immutable;
    ALTER TABLE public.stage_progress_heads DISABLE TRIGGER stage_progress_heads_guard;
    DELETE FROM public.construction_photo_details WHERE work_id = ${id};
    DELETE FROM public.construction_occurrence_resolutions WHERE work_id = ${id};
    DELETE FROM public.construction_journal_entries WHERE work_id = ${id};
    DELETE FROM public.stage_progress_revisions WHERE work_id = ${id};
    DELETE FROM public.stage_progress_heads WHERE work_id = ${id};
    ALTER TABLE public.construction_photo_details ENABLE TRIGGER construction_photo_details_immutable;
    ALTER TABLE public.construction_occurrence_resolutions ENABLE TRIGGER construction_occurrence_resolutions_immutable;
    ALTER TABLE public.construction_journal_entries ENABLE TRIGGER construction_journal_entries_immutable;
    ALTER TABLE public.stage_progress_revisions ENABLE TRIGGER stage_progress_revisions_immutable;
    ALTER TABLE public.stage_progress_heads ENABLE TRIGGER stage_progress_heads_guard;
  END $cleanup$;`;
  execFileSync(process.execPath, [
    resolve(root, "node_modules/supabase/dist/supabase.js"), "db", "query", cleanup,
    "--local", "--workdir", root, "--output-format", "json",
  ], { cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
}

test.describe("evolução física da obra", () => {
  test.skip(process.env.CONSTRULINK_E2E_CONFIG !== "valid", "requer Supabase local e Auth real");

  test("registra progresso e diário no celular, recarrega histórico e preserva livro financeiro", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const owner = await createLocalE2EUser();
    let workId: string | undefined;
    try {
      await signIn(page, owner.email, owner.password);
      await page.getByLabel("Nome da obra").fill(`Obra evolução ${randomUUID()}`);
      await page.getByRole("button", { name: "Criar obra" }).click();
      await expect(page.getByRole("heading", { name: /Obra evolução/ })).toBeVisible();
      await expect(page).toHaveURL(/\/obras\/[0-9a-f-]{36}$/i);
      workId = new URL(page.url()).pathname.split("/").at(-1);
      expect(workId).toMatch(/^[0-9a-f-]{36}$/i);

      const stageResult = await owner.client.from("stages")
        .select("id, name")
        .eq("work_id", workId!)
        .order("sort_order")
        .limit(1)
        .single();
      expect(stageResult.error).toBeNull();
      expect(stageResult.data).not.toBeNull();
      const stage = stageResult.data!;
      const baseline = await owner.client.from("finance_events").select("id", { count: "exact", head: true }).eq("work_id", workId!);
      expect(baseline.error).toBeNull();

      await page.goto(`/obras/${workId}/evolucao`);
      await expect(page.getByRole("heading", { name: "Evolução da obra" })).toBeVisible();
      const stageCard = page.locator("article").filter({ has: page.getByRole("heading", { name: stage.name, exact: true }) });
      await stageCard.getByLabel("Progresso (%)").fill("25");
      await stageCard.getByLabel("Nota desta atualização").fill("Alvenaria observada hoje");
      await stageCard.getByRole("button", { name: "Registrar progresso" }).click();
      await expect(stageCard.getByText(/25% informado pelo proprietário/)).toBeVisible();
      await expect(stageCard.getByText("Histórico do progresso (1)", { exact: true })).toBeVisible();

      await page.getByLabel("Título", { exact: true }).fill("Conferência de alvenaria");
      const journalForm = page.locator('form').filter({ has: page.locator('input[name="title"]') });
      await journalForm.locator('textarea[name="body"]').fill("Paredes conferidas pelo proprietário.");
      await journalForm.locator('select[name="stageId"]').selectOption({ label: stage.name });
      await page.getByRole("button", { name: "Salvar registro" }).click();
      await expect(journalForm.getByRole("status")).toHaveText("Registro adicionado ao diário.");

      await page.reload();
      await expect(page.getByRole("img", { name: "25% concluído" })).toBeVisible();
      await expect(page.getByText("Histórico do progresso (1)", { exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Conferência de alvenaria", exact: true })).toBeVisible();
      await expect(page.getByText("Paredes conferidas pelo proprietário.", { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

      const [history, timeline, balance] = await Promise.all([
        owner.client.rpc("stage_progress_history", { p_work_id: workId!, p_stage_id: stage.id }),
        owner.client.rpc("construction_journal_timeline", { p_work_id: workId! }),
        owner.client.from("finance_events").select("id", { count: "exact", head: true }).eq("work_id", workId!),
      ]);
      expect(history.error).toBeNull();
      expect(history.data).toMatchObject([{ revision: 1, percentage: 25, note: "Alvenaria observada hoje" }]);
      expect(timeline.error).toBeNull();
      expect(timeline.data).toMatchObject([{ title: "Conferência de alvenaria", stage_id: stage.id }]);
      expect(balance.error).toBeNull();
      expect(balance.count).toBe(baseline.count);
    } finally {
      try {
        if (workId) clearProgressHistory(workId);
      } finally {
        await owner.dispose();
      }
    }
  });
});
