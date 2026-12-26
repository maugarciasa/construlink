import { describe, expect, it } from "vitest";
import {
  compareOfferWithHistory,
  joinInstallments,
  matchesItem,
  normalizeItem,
  summarizePriceHistory,
  type PriceRecord,
} from "@/modules/quotes/price-history";

describe("normalizeItem", () => {
  it("remove pontuação e acentos e converte para minúsculas", () => {
    expect(normalizeItem("Cimento CP-II 50kg!")).toBe("cimento cp ii 50kg");
    expect(normalizeItem("Mármore São João & Aço")).toBe("marmore sao joao aco");
  });
});

describe("matchesItem", () => {
  it("encontra correspondência por tokens de palavras relevantes", () => {
    expect(matchesItem("cimento", "Cimento Votoran 50kg")).toBe(true);
    expect(matchesItem("cimento cpii", "Cimento CP-II 50kg")).toBe(true);
    expect(matchesItem("areia media", "Areia Média Lavada")).toBe(true);
  });

  it("não encontra quando termos essenciais não batem", () => {
    expect(matchesItem("tinta", "Cimento Votoran 50kg")).toBe(false);
    expect(matchesItem("cimento branco", "Cimento CP-II cinza")).toBe(false);
  });
});

describe("joinInstallments", () => {
  const row = (n: number, over = {}) => ({
    id: `p${n}`, description: `Porta (${n}/3)`, counterparty: "Loja", amount_cents: 40_000, occurred_on: "2026-12-01", paid: true,
    installment_group: "g" as string | null, installment_number: n as number | null, ...over,
  });
  const single = row(9, { id: "avulsa", description: "Porta (1/2 folha)", amount_cents: 90_000, installment_group: null, installment_number: null });

  it("soma as parcelas numa compra só, com o id da primeira e a descrição sem o número", () => {
    expect(joinInstallments([row(3), single, row(1), row(2)], 100)).toEqual([
      { ...row(1), description: "Porta", amount_cents: 120_000 },
      single,
    ]);
  });

  it("só é paga quando todas as parcelas foram pagas", () => {
    expect(joinInstallments([row(1), row(2), row(3, { paid: false })], 100)[0].paid).toBe(false);
  });

  it("descarta a compra que o limite da consulta pode ter cortado no meio", () => {
    expect(joinInstallments([single, row(1), row(2)], 3)).toEqual([single]);
  });
});

describe("summarizePriceHistory", () => {
  const records: PriceRecord[] = [
    {
      id: "1",
      itemDescription: "Cimento CP II 50kg",
      counterparty: "Depósito Silva",
      amountCents: 3500,
      occurredOn: "2026-09-10",
      source: "expense",
    },
    {
      id: "2",
      itemDescription: "Cimento CP II 50kg",
      counterparty: "Casa do Construtor",
      amountCents: 3200,
      occurredOn: "2026-10-05",
      source: "expense",
      paid: true,
    },
    {
      id: "3",
      itemDescription: "Cimento CP II 50kg",
      counterparty: "Construcenter",
      amountCents: 3800,
      occurredOn: "2026-08-15",
      source: "quote",
    },
    {
      id: "4",
      itemDescription: "Areia Média m³",
      counterparty: "Areial Sul",
      amountCents: 15000,
      occurredOn: "2026-10-01",
      source: "expense",
    },
  ];

  it("calcula último pago, menor preço, maior preço e média para o insumo", () => {
    const summary = summarizePriceHistory("cimento cpii", records);
    expect(summary.matchCount).toBe(3);
    // Último pago (mais recente de source expense é 2026-10-05)
    expect(summary.lastPaid).toMatchObject({
      id: "2",
      amountCents: 3200,
      counterparty: "Casa do Construtor",
      occurredOn: "2026-10-05",
    });
    // Menor preço de todos os registros do item
    expect(summary.lowestPrice).toMatchObject({
      id: "2",
      amountCents: 3200,
    });
    // Maior preço
    expect(summary.highestPrice).toMatchObject({
      id: "3",
      amountCents: 3800,
    });
    // Média: (3500 + 3200 + 3800) / 3 = 3500
    expect(summary.averageCents).toBe(3500);
    expect(summary.history).toHaveLength(3);
    expect(summary.history[0].occurredOn).toBe("2026-10-05");
  });

  it("só despesa paga vira último pago: proposta e conta em aberto ficam só no histórico", () => {
    const unpaid = records.map((r) => ({ ...r, paid: false }));
    const summary = summarizePriceHistory("cimento cpii", unpaid);
    expect(summary.matchCount).toBe(3);
    expect(summary.lastPaid).toBeNull();
    expect(summary.lowestPrice?.amountCents).toBe(3200);
    expect(compareOfferWithHistory(3000, summary)).toBeNull();
  });

  it("retorna resumo vazio para insumo sem correspondência", () => {
    const summary = summarizePriceHistory("tijolo", records);
    expect(summary.matchCount).toBe(0);
    expect(summary.lastPaid).toBeNull();
    expect(summary.lowestPrice).toBeNull();
    expect(summary.highestPrice).toBeNull();
    expect(summary.averageCents).toBeNull();
    expect(summary.history).toEqual([]);
  });
});

describe("compareOfferWithHistory", () => {
  const baseSummary = {
    query: "cimento",
    matchCount: 1,
    lastPaid: {
      id: "1",
      itemDescription: "Cimento",
      counterparty: "Depósito A",
      amountCents: 3000,
      occurredOn: "2026-10-01",
      source: "expense" as const,
    },
    lowestPrice: null,
    highestPrice: null,
    averageCents: 3000,
    history: [],
  };

  it("calcula variação percentual abaixo do último pago", () => {
    const comp = compareOfferWithHistory(2700, baseSummary);
    expect(comp).toMatchObject({
      diffCents: -300,
      percentDiff: -10,
      label: "10% abaixo do último pago",
    });
  });

  it("calcula variação percentual acima do último pago", () => {
    const comp = compareOfferWithHistory(3300, baseSummary);
    expect(comp).toMatchObject({
      diffCents: 300,
      percentDiff: 10,
      label: "10% acima do último pago",
    });
  });

  it("indica mesmo valor quando igual", () => {
    const comp = compareOfferWithHistory(3000, baseSummary);
    expect(comp).toMatchObject({
      diffCents: 0,
      percentDiff: 0,
      label: "Mesmo valor do último pago",
    });
  });

  it("retorna null se não houver último preço pago registrado", () => {
    const emptySummary = { ...baseSummary, lastPaid: null };
    expect(compareOfferWithHistory(3000, emptySummary)).toBeNull();
  });
});
