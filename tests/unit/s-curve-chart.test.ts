import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SCurveChart, visibleMonthLabels } from "@/modules/dashboard/s-curve-chart";
import type { SCurveSummary } from "@/modules/dashboard/s-curve";

describe("visibleMonthLabels", () => {
  const months = (count: number, width: number) => Array.from({ length: count }, (_, i) => (i / (count - 1)) * width);

  it("mostra todos quando cabem", () => {
    expect([...visibleMonthLabels(months(4, 300), 1, 48)].sort()).toEqual([0, 1, 2, 3]);
  });

  it("no celular, mantém o mês atual e as pontas e nunca encosta dois rótulos", () => {
    const xs = months(18, 220);
    const shown = [...visibleMonthLabels(xs, 9, 48)].sort((a, b) => a - b);
    expect(shown).toEqual(expect.arrayContaining([0, 9, 17]));
    for (let i = 1; i < shown.length; i += 1) expect(xs[shown[i]] - xs[shown[i - 1]]).toBeGreaterThanOrEqual(48);
  });

  it("aceita obra sem mês atual e obra de um mês só", () => {
    expect([...visibleMonthLabels(months(2, 300), -1, 48)].sort()).toEqual([0, 1]);
    expect([...visibleMonthLabels([110], 0, 48)]).toEqual([0]);
    expect(visibleMonthLabels([], -1, 48).size).toBe(0);
  });
});

it("a margem da Curva S acompanha o maior valor do eixo", () => {
  const point = (month: string, isCurrent: boolean) => ({ month, label: "out/26", plannedCents: 100, actualCents: 100, isPast: true, isCurrent });
  const chart = (maxCents: number) => renderToStaticMarkup(React.createElement(SCurveChart, {
    summary: { points: [point("2026-10-01", false), point("2026-11-01", true)], maxCents, status: "on_track", variancePercent: 0, hasBudget: true, hasExpectedEnd: true, summaryText: "Curva S" } as unknown as SCurveSummary,
  }));
  const axisStart = (html: string) => Number(/x1="(\d+)"/.exec(html.replace(/<defs>.*?<\/defs>/, ""))?.[1]);
  expect(axisStart(chart(123_456_789))).toBeGreaterThan(axisStart(chart(90_00)));
});
