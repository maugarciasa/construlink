import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalWorkFixtures } from "../helpers/local-cleanup";

describe("owner-scoped work setup", () => {
  let scenario: Scenario;

  beforeAll(async () => {
    scenario = await createScenario();
  });

  afterAll(async () => {
    if (scenario) {
      deleteLocalWorkFixtures([scenario.workA, scenario.workB]);
      await scenario.cleanup();
    }
  });

  it("isolates stages, categories, and environments between a second owner and work", async () => {
    const created = await Promise.all([
      scenario.userA.client.from("stages").insert({ work_id: scenario.workA, name: "Etapa privada", sort_order: 1 }).select("id").single(),
      scenario.userA.client.from("categories").insert({ work_id: scenario.workA, name: "Categoria privada", sort_order: 1 }).select("id").single(),
      scenario.userA.client.from("environments").insert({ work_id: scenario.workA, name: "Ambiente privado", sort_order: 1 }).select("id").single(),
    ]);
    for (const result of created) expect(result.error).toBeNull();

    const foreignReads = await Promise.all([
      scenario.userB.client.from("stages").select("id").eq("work_id", scenario.workA),
      scenario.userB.client.from("categories").select("id").eq("work_id", scenario.workA),
      scenario.userB.client.from("environments").select("id").eq("work_id", scenario.workA),
    ]);
    for (const result of foreignReads) {
      expect(result.error).toBeNull();
      expect(result.data).toEqual([]);
    }

    const foreignWork = await scenario.userB.client
      .from("stages")
      .insert({ work_id: scenario.workA, name: "Tentativa de etapa cruzada" });
    expect(foreignWork.error?.code).toBe("42501");
  });
});
