import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScenario, type Scenario } from "../helpers/scenario";
import {
  deleteWorkProduct,
  getWorkProductSummary,
  listExpenseItems,
  listExpensesFilteredPage,
  listWorkProducts,
  markExpensePaid,
  mergeWorkProducts,
  renameWorkProduct,
  saveExpense,
} from "@/modules/expenses/service";
import { acceptInvite, createInvite } from "@/modules/sharing/service";

describe("expenses products standardization and consolidation", () => {
  let s: Scenario;
  beforeAll(async () => {
    s = await createScenario();
  });
  afterAll(async () => {
    await s?.cleanup();
  });

  it("evita duplicidades por variação de grafia, consolida totais e filtra por produto", async () => {
    const first = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA,
      categoryId: s.categoryA,
      occurredOn: "2026-10-05",
      amountCents: 52000,
      description: "Cimento CP-II 50kg, Areia média",
      creationKey: randomUUID(),
      items: [
        { productName: "Cimento CP-II 50kg", quantity: 10, unit: "sc", unitPriceCents: 3800, totalCents: 38000 },
        { productName: "Areia média", quantity: 1, unit: "m³", unitPriceCents: 14000, totalCents: 14000 },
      ],
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    // Segunda compra com variação de maiúsculas, acentos e espaço no mesmo produto
    const second = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA,
      categoryId: s.categoryA,
      occurredOn: "2026-10-12",
      amountCents: 20000,
      description: "cimento cp ii 50kg (5 sc)",
      items: [
        { productName: "  cimento   cp ii 50kg ", quantity: 5, unit: "sc", unitPriceCents: 4000, totalCents: 20000 },
      ],
    });
    expect(second.ok).toBe(true);

    const catalog = await listWorkProducts(s.userA.client, s.workA, true);
    expect(catalog.map((p) => p.name)).toEqual(["Areia média", "Cimento CP-II 50kg"]);
    const cimento = catalog.find((p) => p.name === "Cimento CP-II 50kg")!;
    expect(cimento.lastUnitPriceCents).toBe(4000);

    const summary = await getWorkProductSummary(s.userA.client, s.workA, {});
    expect(summary).not.toBeNull();
    expect(summary?.totalProductsCents).toBe(72000);
    const cimentoRow = summary?.products.find((p) => p.productId === cimento.id);
    expect(cimentoRow).toMatchObject({
      purchaseCount: 2,
      totalCents: 58000,
      minUnitPriceCents: 3800,
      maxUnitPriceCents: 4000,
      lastUnitPriceCents: 4000,
      units: [{ unit: "sc", qty: 15, totalCents: 58000 }],
    });

    const filteredByProduct = await listExpensesFilteredPage(s.userA.client, s.workA, { productId: cimento.id }, 1);
    expect(filteredByProduct?.count).toBe(2);
    expect(filteredByProduct?.totalCents).toBe(58000);
    expect(filteredByProduct?.expenses[0].items.length).toBeGreaterThan(0);

    // a busca acha pelo produto da nota, sem acento nem maiúscula, e soma com os outros filtros
    expect((await listExpensesFilteredPage(s.userA.client, s.workA, { search: "CIMENTO" }, 1))?.count).toBe(2);
    expect((await listExpensesFilteredPage(s.userA.client, s.workA, { search: "cimento", productId: cimento.id }, 1))?.count).toBe(2);
    expect(await listExpensesFilteredPage(s.userA.client, s.workA, { search: "cimento inexistente" }, 1)).toMatchObject({ count: 0, totalCents: 0 });

    // Edição altera itens e depois permite limpar
    const edited = await saveExpense(s.userA.client, s.userA.id, {
      id: first.data.id,
      workId: s.workA,
      categoryId: s.categoryA,
      occurredOn: "2026-10-05",
      amountCents: 38000,
      description: "Cimento CP-II 50kg (10 sc)",
      items: [{ productId: cimento.id, productName: cimento.name, quantity: 10, unit: "sc", unitPriceCents: 3800, totalCents: 38000 }],
    });
    expect(edited.ok).toBe(true);
    expect(await listExpenseItems(s.userA.client, s.workA, first.data.id)).toHaveLength(1);
  });

  it("não duplica quantidades nem totais de produtos em compras parceladas", async () => {
    const parcelada = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA,
      categoryId: s.categoryA,
      occurredOn: "2026-10-18",
      amountCents: 30000,
      description: "Tijolo 8 furos",
      paid: false,
      dueOn: "2026-11-18",
      installments: 3,
      creationKey: randomUUID(),
      items: [{ productName: "Tijolo 8 furos", quantity: 1, unit: "milheiro", unitPriceCents: 30000, totalCents: 30000 }],
    });
    expect(parcelada.ok).toBe(true);

    const summary = await getWorkProductSummary(s.userA.client, s.workA, {});
    const tijolo = summary?.products.find((p) => p.name === "Tijolo 8 furos");
    expect(tijolo).toMatchObject({
      purchaseCount: 1,
      totalCents: 30000,
      units: [{ unit: "milheiro", qty: 1, totalCents: 30000 }],
    });
    expect(summary?.unitemizedCount).toBe(0);
  });

  it("produto com situação soma só a parte paga ou a pagar da compra parcelada", async () => {
    const compra = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-19", amountCents: 30000, description: "Porta com frete",
      paid: false, dueOn: "2026-11-19", installments: 3, creationKey: randomUUID(),
      items: [{ productName: "Porta", quantity: 2, unit: "un", unitPriceCents: 12000, totalCents: 24000 }, { productName: "Frete da porta", quantity: 1, unit: "un", unitPriceCents: 6000, totalCents: 6000 }],
    });
    if (!compra.ok) throw new Error(compra.error);
    expect((await markExpensePaid(s.userA.client, compra.data.id)).ok).toBe(true);
    const porta = (await listWorkProducts(s.userA.client, s.workA)).find((p) => p.name === "Porta")!;
    const list = (situation?: "pagas" | "a-pagar") => listExpensesFilteredPage(s.userA.client, s.workA, { productId: porta.id, situation }, 1);
    expect(await list()).toMatchObject({ count: 1, totalCents: 24000 });
    expect(await list("pagas")).toMatchObject({ count: 1, totalCents: 8000 });
    const open = await list("a-pagar");
    expect(open).toMatchObject({ count: 2, totalCents: 16000 });
    expect(open?.expenses.map((e) => e.product_total_cents)).toEqual([8000, 8000]);
    for (const [situation, totalCents] of [["pagas", 8000], ["a-pagar", 16000]] as const) {
      const summary = await getWorkProductSummary(s.userA.client, s.workA, { situation });
      // o preço médio sai de units, que continua com a compra inteira
      expect(summary?.products.find((p) => p.productId === porta.id)).toMatchObject({ purchaseCount: 1, totalCents, units: [{ unit: "un", qty: 2, totalCents: 24000 }] });
    }
  });

  it("editar valor e produtos é uma operação só: produto recusado não muda o valor", async () => {
    const criada = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA, categoryId: s.categoryA, occurredOn: "2026-10-21", amountCents: 5000, description: "Prego", creationKey: randomUUID(),
      items: [{ productName: "Prego", quantity: 1, unit: "kg", unitPriceCents: 5000, totalCents: 5000 }],
    });
    if (!criada.ok) throw new Error(criada.error);
    const row = { category_id: s.categoryA, occurred_on: "2026-10-21", amount_cents: 9000, description: "Prego", counterparty: null, notes: null, paid: true, partial: false, due_on: null };
    const item = { product_name: "Prego", quantity: 0, unit: "kg", unit_price_cents: 9000, total_cents: 9000 };
    const save = (client: typeof s.userA.client, quantity: number) => client.rpc("update_expense_with_items", { p_work_id: s.workA, p_expense_id: criada.data.id, p_row: row, p_items: [{ ...item, quantity }] });
    const amount = async () => (await s.userA.client.from("expenses").select("amount_cents").eq("id", criada.data.id).single()).data?.amount_cents;
    expect((await save(s.userA.client, 0)).error).not.toBeNull();
    expect((await save(s.userB.client, 1)).error).not.toBeNull();
    expect(await amount()).toBe(5000);
    expect(await listExpenseItems(s.userA.client, s.workA, criada.data.id)).toMatchObject([{ totalCents: 5000 }]);
    expect((await save(s.userA.client, 1)).error).toBeNull();
    expect(await amount()).toBe(9000);
  });

  it("permite renomear, unificar produtos duplicados e excluir não utilizado", async () => {
    const p1 = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA,
      categoryId: s.categoryA,
      occurredOn: "2026-10-20",
      amountCents: 10000,
      description: "Argamassa AC-I",
      items: [{ productName: "Argamassa AC-I", quantity: 5, unit: "sc", unitPriceCents: 2000, totalCents: 10000 }],
    });
    const p2 = await saveExpense(s.userA.client, s.userA.id, {
      workId: s.workA,
      categoryId: s.categoryA,
      occurredOn: "2026-10-21",
      amountCents: 4400,
      description: "Massa colante ACI",
      items: [{ productName: "Massa colante ACI", quantity: 2, unit: "sc", unitPriceCents: 2200, totalCents: 4400 }],
    });
    expect(p1.ok && p2.ok).toBe(true);

    const catalog = await listWorkProducts(s.userA.client, s.workA);
    const ac1 = catalog.find((p) => p.name === "Argamassa AC-I")!;
    const massa = catalog.find((p) => p.name === "Massa colante ACI")!;
    const cimento = catalog.find((p) => p.name === "Cimento CP-II 50kg")!;

    // Colisão de nome no rename é bloqueada com mensagem amigável
    const collision = await renameWorkProduct(s.userA.client, {
      workId: s.workA,
      productId: massa.id,
      name: "cimento cp ii 50kg",
      defaultUnit: "sc",
      defaultCategoryId: null,
    });
    expect(collision.ok).toBe(false);

    // Unificação soma os históricos e remove a duplicata
    expect((await mergeWorkProducts(s.userA.client, { workId: s.workA, sourceId: massa.id, targetId: ac1.id })).ok).toBe(true);
    const summary = await getWorkProductSummary(s.userA.client, s.workA, {});
    expect(summary?.products.find((p) => p.productId === massa.id)).toBeUndefined();
    expect(summary?.products.find((p) => p.productId === ac1.id)).toMatchObject({
      purchaseCount: 2,
      totalCents: 14400,
      units: [{ unit: "sc", qty: 7, totalCents: 14400 }],
    });

    // Renomear produto padrão
    expect(
      (await renameWorkProduct(s.userA.client, {
        workId: s.workA,
        productId: ac1.id,
        name: "Argamassa AC-I 20kg",
        defaultUnit: "sc",
        defaultCategoryId: s.categoryA,
      })).ok,
    ).toBe(true);
    expect((await listWorkProducts(s.userA.client, s.workA)).some((p) => p.name === "Argamassa AC-I 20kg")).toBe(true);

    // Excluir produto com compras falha; produto sem compras (Areia média, que foi removida na edição) pode ser excluído
    expect((await deleteWorkProduct(s.userA.client, { workId: s.workA, productId: cimento.id })).ok).toBe(false);
    const areia = (await listWorkProducts(s.userA.client, s.workA)).find((p) => p.name === "Areia média")!;
    expect((await deleteWorkProduct(s.userA.client, { workId: s.workA, productId: areia.id })).ok).toBe(true);
  });

  it("respeita RLS entre estranho, acompanhante e lançador", async () => {
    const viewer = await s.addUser();
    const launcher = await s.addUser();
    for (const [u, role] of [[viewer, "viewer"], [launcher, "launcher"]] as const) {
      const inv = await createInvite(s.userA.client, s.workA, role);
      if (!inv.ok) throw new Error(inv.error);
      expect((await acceptInvite(u.client, inv.data.token)).ok).toBe(true);
    }

    // Estranho não vê nada
    expect(await listWorkProducts(s.userB.client, s.workA)).toEqual([]);
    expect(await getWorkProductSummary(s.userB.client, s.workA, {})).toMatchObject({ products: [], totalProductsCents: 0 });

    // Acompanhante lê resumo, não unifica nem renomeia
    expect((await getWorkProductSummary(viewer.client, s.workA, {}))?.products.length).toBeGreaterThan(0);
    const firstProd = (await listWorkProducts(s.userA.client, s.workA))[0];
    expect((await renameWorkProduct(viewer.client, { workId: s.workA, productId: firstProd.id, name: "X", defaultUnit: "un" })).ok).toBe(false);

    // Lançador vê catálogo para lançar, mas não vê resumo consolidado nem edita catálogo
    expect((await listWorkProducts(launcher.client, s.workA)).length).toBeGreaterThan(0);
    expect(await getWorkProductSummary(launcher.client, s.workA, {})).toBeNull();
    expect(
      (await saveExpense(launcher.client, s.userA.id, {
        workId: s.workA,
        categoryId: s.categoryA,
        occurredOn: "2026-10-22",
        amountCents: 5000,
        description: "Prego 17x21 (2 kg)",
        paid: false,
        dueOn: "2026-10-22",
        items: [{ productName: "Prego 17x21", quantity: 2, unit: "kg", unitPriceCents: 2500, totalCents: 5000 }],
      })).ok,
    ).toBe(true);
  });
});
