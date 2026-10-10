import { describe, expect, it } from "vitest";
import { phaseStatus } from "@/modules/schedule/phase-status";
import { phaseInputSchema } from "@/modules/schedule/schema";

const p = (plannedStart: string, plannedEnd: string, percentDone: number) => ({ plannedStart, plannedEnd, percentDone });

describe("phaseStatus", () => {
  const today = "2026-10-10";
  it("concluída vence qualquer data", () => expect(phaseStatus(p("2026-01-01", "2026-02-01", 100), today)).toBe("done"));
  it("atrasada: fim passou e não chegou a 100%", () => expect(phaseStatus(p("2026-09-01", "2026-10-09", 80), today)).toBe("late"));
  it("em andamento: hoje dentro do período (inclusive o último dia)", () => {
    expect(phaseStatus(p("2026-10-01", "2026-10-10", 10), today)).toBe("running");
    expect(phaseStatus(p("2026-10-10", "2026-10-20", 0), today)).toBe("running");
  });
  it("planejada: começa depois de hoje", () => expect(phaseStatus(p("2026-10-11", "2026-11-01", 0), today)).toBe("planned"));
});

describe("phaseInputSchema", () => {
  const ok = { workId: "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f", name: "  Fundação ", plannedStart: "2026-10-01", plannedEnd: "2026-10-01", percentDone: 0 };
  it("aceita e limpa o nome; fim igual ao início vale", () => {
    const r = phaseInputSchema.safeParse(ok);
    expect(r.success && r.data.name).toBe("Fundação");
  });
  it("rejeita fim antes do início", () => {
    const r = phaseInputSchema.safeParse({ ...ok, plannedEnd: "2026-09-30" });
    expect(!r.success && r.error.issues[0].message).toBe("A data final deve ser igual ou depois da inicial");
  });
  it("rejeita nome vazio/longo, data inválida e percentual fora de 0..100", () => {
    for (const bad of [{ name: " " }, { name: "x".repeat(81) }, { plannedStart: "2026-13-01" }, { plannedEnd: "x" }, { percentDone: 101 }, { percentDone: -1 }, { percentDone: 1.5 }, { workId: "x" }]) {
      expect(phaseInputSchema.safeParse({ ...ok, ...bad }).success).toBe(false);
    }
  });
});
