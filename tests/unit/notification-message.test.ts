import { describe, expect, it } from "vitest";
import { buildPayload, type DueAlertGroup } from "@/modules/notifications/message";

const base: DueAlertGroup = { userId: "u", workId: "11111111-1111-4111-8111-111111111111", workName: "Casa da praia", kind: "hoje", count: 2, totalCents: 123456, daysBefore: 3, endpoints: [] };

describe("buildPayload", () => {
  it("no singular e no plural", () => {
    expect(buildPayload({ ...base, kind: "hoje", count: 1 }).title).toBe("1 conta vence hoje");
    expect(buildPayload({ ...base, kind: "hoje", count: 2 }).title).toBe("2 contas vencem hoje");
    expect(buildPayload({ ...base, kind: "vencida", count: 1 }).title).toBe("1 conta vencida");
    expect(buildPayload({ ...base, kind: "vencida", count: 3 }).title).toBe("3 contas vencidas");
    expect(buildPayload({ ...base, kind: "antes", count: 2, daysBefore: 3 }).title).toBe("2 contas vencem em 3 dias");
    expect(buildPayload({ ...base, kind: "antes", count: 1, daysBefore: 1 }).title).toBe("1 conta vence amanhã");
  });
  it("corpo genérico: sem nome da obra nem valor, que aparecem na tela bloqueada", () => {
    const p = buildPayload(base);
    expect(p.body).toBe("Toque para ver as contas a pagar.");
    expect(p.body).not.toContain("Casa da praia");
    expect(p.body).not.toContain("1.234,56");
    expect(p.url).toBe("/obras/11111111-1111-4111-8111-111111111111/despesas?situacao=a-pagar");
    expect(p.tag).toBe("vencimento-11111111-1111-4111-8111-111111111111-hoje");
  });
});
