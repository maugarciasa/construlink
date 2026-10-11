import { describe, expect, it } from "vitest";
import { shoppingList, stockLevel } from "@/modules/stock/balance";

describe("stockLevel", () => {
  it("negativo, baixo e ok", () => {
    expect(stockLevel(-1, 5)).toBe("negative");
    expect(stockLevel(-0.5, 0)).toBe("negative");
    expect(stockLevel(3, 5)).toBe("low");
    expect(stockLevel(5, 5)).toBe("ok");
    expect(stockLevel(0, 0)).toBe("ok");
  });
});

describe("shoppingList", () => {
  it("inclui só o que está abaixo do mínimo, com a quantidade que falta", () => {
    const rows = [
      { name: "Cimento", unit: "saco", balance: 3, minQty: 10 },
      { name: "Areia", unit: "m³", balance: 2.5, minQty: 2 },
      { name: "Prego", unit: "kg", balance: -1.25, minQty: 0 },
      { name: "Tinta", unit: "lata", balance: 0.1, minQty: 0.3 },
      { name: "Brita", unit: "m³", balance: 4, minQty: 4 },
    ];
    expect(shoppingList(rows)).toEqual([
      { name: "Cimento", unit: "saco", toBuy: 7 },
      { name: "Prego", unit: "kg", toBuy: 1.25 },
      { name: "Tinta", unit: "lata", toBuy: 0.2 },
    ]);
  });

  it("saída maior que o saldo: o item negativo abaixo do mínimo pede o mínimo mais o que faltou", () => {
    expect(shoppingList([{ name: "Cimento", unit: "saco", balance: -2, minQty: 10 }])).toEqual([{ name: "Cimento", unit: "saco", toBuy: 12 }]);
  });
});
