import { expect, it } from "vitest";
import { rankOffers } from "@/modules/quotes/compare";

it("menor total primeiro; empate decide pelo menor prazo; diferença para a melhor", () => {
  const ranked = rankOffers([
    { id: "a", totalCents: 120_00, deliveryDays: 5 },
    { id: "b", totalCents: 100_00, deliveryDays: 10 },
    { id: "c", totalCents: 100_00, deliveryDays: 2 },
    { id: "d", totalCents: 100_00, deliveryDays: null },
  ]);
  expect(ranked.map((r) => r.id)).toEqual(["c", "b", "d", "a"]);
  expect(ranked.map((r) => r.diffCents)).toEqual([0, 0, 0, 20_00]);
  expect(ranked[0].rank).toBe(1);
});

it("lista vazia", () => expect(rankOffers([])).toEqual([]));

it("dois prazos ausentes e mesmo total: ordem de entrada", () => {
  const ranked = rankOffers([
    { id: "x", totalCents: 1, deliveryDays: null },
    { id: "y", totalCents: 1, deliveryDays: null },
  ]);
  expect(ranked.map((r) => r.id)).toEqual(["x", "y"]);
});
