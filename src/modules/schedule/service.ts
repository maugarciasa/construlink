import { fail, GENERIC_ERROR, type Db, type ServiceResult } from "@/modules/shared/result";
import { normalizeName } from "@/modules/professionals/group";
import { phaseInputSchema } from "./schema";

export interface Phase {
  id: string; name: string; plannedStart: string; plannedEnd: string; percentDone: number; position: number;
}

export async function listPhases(db: Db, workId: string): Promise<ServiceResult<Phase[]>> {
  const res = await db
    .from("work_phases")
    .select("id, name, planned_start, planned_end, percent_done, position")
    .eq("work_id", workId)
    .order("planned_start")
    .order("position");
  if (res.error) return fail(GENERIC_ERROR);
  return {
    ok: true,
    data: res.data.map((p) => ({
      id: p.id, name: p.name, plannedStart: p.planned_start, plannedEnd: p.planned_end, percentDone: p.percent_done, position: p.position,
    })),
  };
}

export async function savePhase(db: Db, ownerId: string, input: unknown): Promise<ServiceResult<{ id: string }>> {
  const parsed = phaseInputSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Dados inválidos");
  const { workId, name, plannedStart, plannedEnd, percentDone } = parsed.data;
  const existing = await db.from("work_phases").select("id, name").eq("work_id", workId);
  if (existing.error) return fail(GENERIC_ERROR);
  // a unicidade do banco diferencia maiúsculas; aqui evitamos duplicar "Pintura" e "pintura"
  const match = existing.data.find((p) => normalizeName(p.name) === normalizeName(name));
  const res = match
    ? await db
        .from("work_phases")
        .update({ planned_start: plannedStart, planned_end: plannedEnd, percent_done: percentDone })
        .eq("id", match.id)
        .select("id")
    : await db
        .from("work_phases")
        .insert({ owner_id: ownerId, work_id: workId, name, planned_start: plannedStart, planned_end: plannedEnd, percent_done: percentDone, position: existing.data.length })
        .select("id");
  if (res.error?.code === "23505") return fail("Já existe uma fase com esse nome.");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: { id: res.data[0].id } };
}

export async function deletePhase(db: Db, workId: string, phaseId: string): Promise<ServiceResult> {
  const res = await db.from("work_phases").delete().eq("id", phaseId).eq("work_id", workId).select("id");
  if (res.error || res.data.length === 0) return fail(GENERIC_ERROR);
  return { ok: true, data: undefined };
}
