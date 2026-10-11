export type StockLevel = "negative" | "low" | "ok";

/** Negativo quando saiu mais do que entrou; baixo abaixo do mínimo (mínimo zero nunca fica baixo). */
export const stockLevel = (balance: number, minQty: number): StockLevel =>
  balance < 0 ? "negative" : minQty > 0 && balance < minQty ? "low" : "ok";

// numeric(12,3): 3 casas tiram o resíduo de ponto flutuante (0.3 - 0.1 = 0.19999999999999998)
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** O que comprar para voltar ao mínimo. Saldo negativo entra mesmo sem mínimo: repõe o que faltou. */
export function shoppingList(rows: { name: string; unit: string; balance: number; minQty: number }[]) {
  return rows
    .filter((r) => stockLevel(r.balance, r.minQty) !== "ok")
    .map((r) => ({ name: r.name, unit: r.unit, toBuy: round3(Math.max(r.minQty, 0) - r.balance) }));
}
