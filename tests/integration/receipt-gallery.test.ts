import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import { saveExpense } from "@/modules/expenses/service";
import { attachReceipt } from "@/modules/expenses/receipts";
import { GALLERY_PAGE_SIZE, listWorkReceipts } from "@/modules/expenses/receipt-gallery";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("listWorkReceipts", () => {
  let s: Scenario;

  async function add(owner: "A" | "B", input: { occurredOn: string; description: string; counterparty?: string }) {
    const u = owner === "A" ? s.userA : s.userB;
    const e = await saveExpense(u.client, u.id, {
      workId: owner === "A" ? s.workA : s.workB,
      categoryId: owner === "A" ? s.categoryA : s.categoryB,
      amountCents: 1500,
      ...input,
    });
    if (!e.ok) throw new Error("setup");
    const r = await attachReceipt(u.client, u.id, e.data.id, { bytes: png, mimeType: "image/png" });
    if (!r.ok) throw new Error("setup");
  }

  beforeAll(async () => {
    s = await createScenario();
    await add("A", { occurredOn: "2026-09-10", description: "Cimento CP-II", counterparty: "Casa do Construtor" });
    await add("A", { occurredOn: "2026-10-02", description: "Tinta 100% acrílica", counterparty: "Tintas_Brasil" });
    await add("B", { occurredOn: "2026-10-03", description: "Cimento do vizinho" });
  });
  afterAll(async () => {
    await s?.cleanup();
  });

  it("lista só as notas da obra, com URL assinada e dados da despesa", async () => {
    const res = await listWorkReceipts(s.userA.client, s.workA);
    expect(res.total).toBe(2);
    expect(res.items.map((i) => i.description)).toEqual(["Tinta 100% acrílica", "Cimento CP-II"]);
    expect((await fetch(res.items[0].url)).ok).toBe(true);
    expect(res.items[0]).toMatchObject({ amountCents: 1500, counterparty: "Tintas_Brasil", occurredOn: "2026-10-02" });
  });

  it("busca por descrição e fornecedor, sem diferenciar maiúsculas", async () => {
    expect((await listWorkReceipts(s.userA.client, s.workA, { q: "CIMENTO" })).items).toHaveLength(1);
    expect((await listWorkReceipts(s.userA.client, s.workA, { q: "construtor" })).items).toHaveLength(1);
    expect((await listWorkReceipts(s.userA.client, s.workA, { q: "nada" })).items).toHaveLength(0);
  });

  it("trata % e _ como texto literal", async () => {
    expect((await listWorkReceipts(s.userA.client, s.workA, { q: "100%" })).items).toHaveLength(1);
    expect((await listWorkReceipts(s.userA.client, s.workA, { q: "%" })).items).toHaveLength(1);
    expect((await listWorkReceipts(s.userA.client, s.workA, { q: "Tintas_B" })).items).toHaveLength(1);
    expect((await listWorkReceipts(s.userA.client, s.workA, { q: "Tintas.B" })).items).toHaveLength(0);
    expect((await listWorkReceipts(s.userA.client, s.workA, { q: 'a,b)"' })).items).toHaveLength(0);
  });

  it("filtra por mês da despesa", async () => {
    const res = await listWorkReceipts(s.userA.client, s.workA, { month: "2026-09" });
    expect(res.items.map((i) => i.description)).toEqual(["Cimento CP-II"]);
  });

  it("isola usuários", async () => {
    expect((await listWorkReceipts(s.userB.client, s.workA)).total).toBe(0);
    expect((await listWorkReceipts(s.userA.client, s.workB)).total).toBe(0);
    const b = await listWorkReceipts(s.userB.client, s.workB);
    expect(b.items.map((i) => i.description)).toEqual(["Cimento do vizinho"]);
  });

  it("pagina de 30 em 30", async () => {
    await Promise.all(Array.from({ length: GALLERY_PAGE_SIZE }, (_, i) => add("A", { occurredOn: "2026-08-01", description: `Lote ${i}` })));
    const first = await listWorkReceipts(s.userA.client, s.workA);
    expect(first.total).toBe(GALLERY_PAGE_SIZE + 2);
    expect(first.pageCount).toBe(2);
    expect(first.items).toHaveLength(GALLERY_PAGE_SIZE);
    const second = await listWorkReceipts(s.userA.client, s.workA, { page: 2 });
    expect(second.items).toHaveLength(2);
    const ids = new Set([...first.items, ...second.items].map((i) => i.id));
    expect(ids.size).toBe(GALLERY_PAGE_SIZE + 2);
    const past = await listWorkReceipts(s.userA.client, s.workA, { page: 99 });
    expect(past).toMatchObject({ page: 2, pageCount: 2, failed: false });
    expect(past.items).toHaveLength(2);
  });
});
