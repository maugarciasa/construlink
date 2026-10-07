import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Scenario } from "../helpers/scenario";
import { createScenario } from "../helpers/scenario";
import { deleteLocalFinancialFixtures, deleteLocalWorkFixtures } from "../helpers/local-cleanup";

async function rpc(client: SupabaseClient, name: string, args: Record<string, unknown>) {
  return (client as unknown as { rpc(name: string, args: Record<string, unknown>): Promise<{ error: { code?: string } | null }> }).rpc(name, args);
}

describe("work archive and delete", () => {
  let scenario: Scenario;
  const created: string[] = [];

  beforeAll(async () => {
    scenario = await createScenario();
  });

  afterAll(async () => {
    if (scenario) {
      deleteLocalFinancialFixtures([scenario.workA, scenario.workB, ...created]);
      deleteLocalWorkFixtures([scenario.workA, scenario.workB, ...created]);
      await scenario.cleanup();
    }
  });

  async function newWork(name: string) {
    const id = randomUUID();
    created.push(id);
    const work = await scenario.userA.client.from("works").insert({ id, name, owner_id: scenario.userA.id, characteristics: {} }).select("id").single();
    expect(work.error).toBeNull();
    const setup = await Promise.all([
      scenario.userA.client.from("stages").insert({ work_id: id, name: "Etapa", sort_order: 0 }),
      scenario.userA.client.from("categories").insert({ work_id: id, name: "Categoria", sort_order: 0 }),
      scenario.userA.client.from("environments").insert({ work_id: id, name: "Ambiente", sort_order: 0 }),
    ]);
    for (const result of setup) expect(result.error).toBeNull();
    return id;
  }

  it("deletes a work that only has the initial setup", async () => {
    const id = await newWork("Obra recém-criada");
    expect((await rpc(scenario.userA.client, "delete_empty_work", { p_work_id: id })).error).toBeNull();
    const after = await scenario.userA.client.from("works").select("id").eq("id", id);
    expect(after.data).toEqual([]);
  });

  it("refuses to delete a work with records and keeps it intact", async () => {
    const id = await newWork("Obra com histórico");
    const counterparty = await scenario.userA.client.from("counterparties").insert({ work_id: id, name: "Fornecedor" });
    expect(counterparty.error).toBeNull();
    const result = await rpc(scenario.userA.client, "delete_empty_work", { p_work_id: id });
    expect(result.error?.code).toBe("P0001");
    const stages = await scenario.userA.client.from("stages").select("id").eq("work_id", id);
    expect(stages.data).toHaveLength(1);
  });

  it("does not let another owner delete the work", async () => {
    const id = await newWork("Obra de outro dono");
    const result = await rpc(scenario.userB.client, "delete_empty_work", { p_work_id: id });
    expect(result.error?.code).toBe("42501");
    const still = await scenario.userA.client.from("works").select("id").eq("id", id);
    expect(still.data).toHaveLength(1);
  });

  it("archives and reactivates through the status column", async () => {
    const id = await newWork("Obra para arquivar");
    const archived = await scenario.userA.client.from("works").update({ status: "archived" }).eq("id", id).select("status").single();
    expect(archived.data?.status).toBe("archived");
    const active = await scenario.userA.client.from("works").update({ status: "active" }).eq("id", id).select("status").single();
    expect(active.data?.status).toBe("active");
  });
});
