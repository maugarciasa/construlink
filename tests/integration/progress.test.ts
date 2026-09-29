import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalWorkFixtures } from "../helpers/local-cleanup";

function cleanProgressRows(workId: string) {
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
  try {
    execFileSync(process.execPath, [
      resolve(root, "node_modules/supabase/dist/supabase.js"), "db", "query", cleanup,
      "--local", "--workdir", root, "--output-format", "json",
    ], { cwd: root, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const processError = error && typeof error === "object" ? error as { stderr?: Buffer; stdout?: Buffer } : undefined;
    const message = `${processError?.stderr?.toString() ?? ""}\n${processError?.stdout?.toString() ?? ""}`
      .split(/\r?\n/).filter((line) => line && !line.includes("Connecting to local database")).slice(-3).join(" ");
    throw new Error(message ? `Could not clean progress fixtures: ${message}` : "Could not clean progress fixtures from the local database.");
  }
}

type ProgressRpcClient = {
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

function progressRpc(client: Scenario["userA"]["client"], name: string, args: Record<string, unknown>) {
  return (client as unknown as ProgressRpcClient).rpc(name, args);
}

describe("construction progress commands", () => {
  let scenario: Scenario;
  let stageId: string;

  beforeAll(async () => {
    scenario = await createScenario();
    const inserted = await scenario.userA.client.from("stages")
      .insert({ work_id: scenario.workA, name: "Fundação" })
      .select("id")
      .single();
    if (inserted.error) throw inserted.error;
    stageId = inserted.data.id;
  });

  afterAll(async () => {
    if (scenario) {
      cleanProgressRows(scenario.workA);
      deleteLocalWorkFixtures([scenario.workA]);
      await scenario.cleanup();
    }
  });

  it("records 0 and 100 percent without changing financial books or inventing actual dates", async () => {
    const before = await scenario.userA.client.from("finance_events").select("id", { count: "exact", head: true }).eq("work_id", scenario.workA);
    const first = await progressRpc(scenario.userA.client, "record_stage_progress", {
      p_work_id: scenario.workA, p_stage_id: stageId, p_expected_revision: 0,
      p_percentage: 0, p_note: null, p_progress_on: null,
    });
    expect(first.error).toBeNull();
    const second = await progressRpc(scenario.userA.client, "record_stage_progress", {
      p_work_id: scenario.workA, p_stage_id: stageId, p_expected_revision: 1,
      p_percentage: 100, p_note: "Concluída", p_progress_on: null,
    });
    expect(second.error).toBeNull();

    const [overview, history, after] = await Promise.all([
      progressRpc(scenario.userA.client, "stage_progress_overview", { p_work_id: scenario.workA }),
      scenario.userA.client.from("stage_progress_revisions").select("revision, percentage").eq("work_id", scenario.workA).eq("stage_id", stageId).order("revision"),
      scenario.userA.client.from("finance_events").select("id", { count: "exact", head: true }).eq("work_id", scenario.workA),
    ]);
    expect(overview.error).toBeNull();
    expect(overview.data).toMatchObject([{ stage_id: stageId, percentage: 100, derived_status: "completed", actual_end_on: null }]);
    expect(history.error).toBeNull();
    expect(history.data).toEqual([{ revision: 1, percentage: 0 }, { revision: 2, percentage: 100 }]);
    expect(after.error).toBeNull();
    expect(after.count).toBe(before.count);
  });

  it("rejects a future local date and a stale concurrent revision", async () => {
    const dayAfterTomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const stale = await Promise.all([
      progressRpc(scenario.userA.client, "record_stage_progress", {
        p_work_id: scenario.workA, p_stage_id: stageId, p_expected_revision: 2,
        p_percentage: 40, p_note: null, p_progress_on: null,
      }),
      progressRpc(scenario.userA.client, "record_stage_progress", {
        p_work_id: scenario.workA, p_stage_id: stageId, p_expected_revision: 2,
        p_percentage: 60, p_note: null, p_progress_on: null,
      }),
    ]);
    expect(stale.filter(({ error }) => error === null)).toHaveLength(1);
    expect(stale.filter(({ error }) => error?.code === "40001")).toHaveLength(1);

    const future = await progressRpc(scenario.userA.client, "record_stage_progress", {
      p_work_id: scenario.workA, p_stage_id: stageId, p_expected_revision: 3,
      p_percentage: 50, p_note: null, p_progress_on: dayAfterTomorrow,
    });
    expect(future.error?.code).toBe("22023");
  });

  it("keeps diary and occurrence data owner-scoped and resolves occurrences explicitly", async () => {
    const stage = await progressRpc(scenario.userA.client, "create_construction_journal_entry", {
      p_work_id: scenario.workA, p_stage_id: stageId, p_entry_type: "diary",
      p_occurred_on: null, p_title: "Concretagem", p_body: "Lançamento da primeira etapa.",
      p_priority: "normal", p_weather: null, p_field_conditions: null,
    });
    expect(stage.error).toBeNull();

    const occurrence = await progressRpc(scenario.userA.client, "create_construction_journal_entry", {
      p_work_id: scenario.workA, p_stage_id: stageId, p_entry_type: "occurrence",
      p_occurred_on: null, p_title: "Ajuste necessário", p_body: "Conferir alinhamento antes da próxima etapa.",
      p_priority: "high", p_weather: null, p_field_conditions: "Área isolada.",
    });
    expect(occurrence.error).toBeNull();
    const entryId = (occurrence.data as { id: string }).id;

    const foreign = await progressRpc(scenario.userB.client, "resolve_construction_occurrence", {
      p_work_id: scenario.workA, p_entry_id: entryId, p_note: "Tentativa não autorizada",
    });
    expect(foreign.error?.code).toBe("42501");

    const resolved = await progressRpc(scenario.userA.client, "resolve_construction_occurrence", {
      p_work_id: scenario.workA, p_entry_id: entryId, p_note: "Alinhamento revisado.",
    });
    expect(resolved.error).toBeNull();
    const timeline = await progressRpc(scenario.userA.client, "construction_journal_timeline", {
      p_work_id: scenario.workA,
    });
    expect(timeline.error).toBeNull();
    const timelineRows = timeline.data as Array<Record<string, unknown>> | null;
    expect(timelineRows).toHaveLength(2);
    expect(timelineRows?.find(({ entry_id }) => entry_id === entryId)).toMatchObject({
      entry_id: entryId, entry_type: "occurrence", priority: "high",
      resolved_on: expect.any(String), resolution_note: "Alinhamento revisado.",
    });
  });

  it("does not expose another owner's stage timeline", async () => {
    const foreign = await scenario.userB.client.rpc("stage_progress_overview", { p_work_id: scenario.workA });
    expect(foreign.error?.code).toBe("42501");
  });
});
