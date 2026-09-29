import { afterEach, describe, expect, it } from "vitest";
import type { Scenario } from "../helpers/scenario";
import { deleteLocalWorkFixtures } from "../helpers/local-cleanup";
import { createScenario } from "../helpers/scenario";

const scenarios: Scenario[] = [];

afterEach(async () => {
  await Promise.all(scenarios.splice(0).map(async (scenario) => {
    deleteLocalWorkFixtures([scenario.workA, scenario.workB]);
    await scenario.cleanup();
  }));
});

describe("private owner export", () => {
  it("returns all work rows in one owner-scoped payload with exact numeric text", async () => {
    const scenario = await createScenario();
    scenarios.push(scenario);

    const inserted = await scenario.userA.client.from("stages").insert([
      { work_id: scenario.workA, name: "Etapa ágil, inicial", sort_order: 9 },
      { work_id: scenario.workA, name: "Etapa final\nrevisada", sort_order: 2 },
    ]);
    if (inserted.error) throw inserted.error;

    const { data, error } = await scenario.userA.client.rpc("work_export_payload", { p_work_id: scenario.workA });
    expect(error).toBeNull();
    expect(data).toMatchObject({
      schemaVersion: 1,
      workId: scenario.workA,
      tables: {
        works: { rows: [{ id: scenario.workA }] },
        stages: { numericColumns: ["sort_order", "version"] },
      },
    });
    const stageRows = (data as { tables: { stages: { rows: Array<Record<string, unknown>> } } }).tables.stages.rows;
    expect(stageRows).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Etapa ágil, inicial", sort_order: "9" }),
      expect.objectContaining({ name: "Etapa final\nrevisada", sort_order: "2" }),
    ]));
  });

  it("does not export another owner's work", async () => {
    const scenario = await createScenario();
    scenarios.push(scenario);

    const { data, error } = await scenario.userA.client.rpc("work_export_payload", { p_work_id: scenario.workB });
    expect(data).toBeNull();
    expect(error?.code).toBe("42501");
  });
});
