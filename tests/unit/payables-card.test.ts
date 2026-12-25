import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { summarizePayables } from "@/modules/dashboard/payables";
import { PayablesCard } from "@/modules/dashboard/summary-cards";

const today = "2026-12-25";
const bill = (description: string, amount_cents: number, due_on: string) => ({ id: description, description, amount_cents, due_on });
const render = (bills: ReturnType<typeof bill>[]) =>
  renderToStaticMarkup(createElement(PayablesCard, { workId: "obra", payables: summarizePayables(bills, today) })).replace(/&nbsp;|\u00a0/g, " ");

describe("cartão A pagar", () => {
  it("lista as vencidas com data e valor, antes das próximas", () => {
    const html = render([bill("Cimento", 15_000, "2026-12-28"), bill("Areia", 30_000, "2026-12-20")]);
    expect(html).toContain("Já venceram");
    expect(html).toMatch(/20\/12\/2026<\/span> Areia.*R\$ 300,00/);
    expect(html.indexOf("Areia")).toBeLessThan(html.indexOf("Cimento"));
    expect(html).toMatch(/>28\/12<\/span> Cimento/);
  });

  it("sem vencidas não mostra a seção", () => {
    expect(render([bill("Cimento", 15_000, today)])).not.toContain("Já venceram");
  });

  it("mostra as 5 mais antigas e conta o resto", () => {
    const html = render(Array.from({ length: 7 }, (_, i) => bill(`Conta ${i + 1}`, 100, `2026-12-0${i + 1}`)));
    expect(html).toContain("7 vencidas");
    expect(html).toContain("Conta 5");
    expect(html).not.toContain("Conta 6");
    expect(html).toContain("e mais 2 vencidas");
  });
});
