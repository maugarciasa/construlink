import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parsePublicSummary, percentSpent } from "@/modules/transparency/summary";
import { PublicSummaryView } from "@/modules/transparency/public-summary-view";
import { publicLinkInputSchema } from "@/modules/transparency/schemas";

describe("parsePublicSummary", () => {
  it("aceita o JSON mínimo e o completo", () => {
    expect(parsePublicSummary({ title: null, workName: "Casa", status: "active", expectedEndOn: null })).not.toBeNull();
    const full = parsePublicSummary({
      title: "Família", workName: "Casa", status: "archived", expectedEndOn: "2027-03-01",
      totals: { spentCents: 13000, paidCents: 10000, pendingCents: 3000 },
      budget: { plannedCents: 50000 },
      categories: [{ name: "Fundação", spentCents: 13000, plannedCents: 50000 }],
      progress: { percent: 65, asOf: "2026-10-05" },
    });
    expect(full?.categories?.[0].name).toBe("Fundação");
    expect(full?.progress).toEqual({ percent: 65, asOf: "2026-10-05" });
  });
  it("recusa lixo e null", () => {
    expect(parsePublicSummary(null)).toBeNull();
    expect(parsePublicSummary({ workName: 1 })).toBeNull();
    expect(parsePublicSummary("texto")).toBeNull();
    expect(parsePublicSummary({ title: null, workName: "Casa", status: "active", expectedEndOn: null, progress: { percent: 101, asOf: "2026-10-05" } })).toBeNull();
  });
});

describe("parsePublicSummary: limite de categorias", () => {
  const base = { title: null, workName: "Casa", status: "active", expectedEndOn: null };
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `C${i}`, spentCents: 0 }));
  it("aceita até 300 categorias e recusa 301", () => {
    expect(parsePublicSummary({ ...base, categories: many(201) })).not.toBeNull();
    expect(parsePublicSummary({ ...base, categories: many(300) })).not.toBeNull();
    expect(parsePublicSummary({ ...base, categories: many(301) })).toBeNull();
  });
});

describe("percentSpent", () => {
  it("arredonda e não divide por zero", () => {
    expect(percentSpent(13000, 50000)).toBe(26);
    expect(percentSpent(60000, 50000)).toBe(120);
    expect(percentSpent(100, 0)).toBeNull();
  });
});

describe("publicLinkInputSchema", () => {
  const base = { workId: "8f14e45f-ceea-4e7a-9a3b-1c2d3e4f5a6b", title: "  Família ", showTotals: true, showCategories: false, showBudget: false, showProgress: false, expiresInDays: 30 };
  it("normaliza título e vazio vira null", () => {
    expect(publicLinkInputSchema.parse(base).title).toBe("Família");
    expect(publicLinkInputSchema.parse({ ...base, title: "  " }).title).toBeNull();
  });
  it("recusa nada para mostrar, validade fora da lista e título longo", () => {
    expect(publicLinkInputSchema.safeParse({ ...base, showTotals: false }).success).toBe(false);
    expect(publicLinkInputSchema.safeParse({ ...base, expiresInDays: 5 }).success).toBe(false);
    expect(publicLinkInputSchema.safeParse({ ...base, title: "x".repeat(81) }).success).toBe(false);
    expect(publicLinkInputSchema.safeParse({ ...base, showTotals: false, showBudget: true }).success).toBe(true);
    expect(publicLinkInputSchema.safeParse({ ...base, showTotals: false, showProgress: true }).success).toBe(true);
  });
});

describe("PublicSummaryView", () => {
  const render = (plannedCents: number) => renderToStaticMarkup(createElement(PublicSummaryView, { summary: parsePublicSummary({
    title: null, workName: "Casa", status: "active", expectedEndOn: null,
    budget: { plannedCents }, categories: [{ name: "Fundação", spentCents: 13000, plannedCents }],
  })! }));
  it("só mostra o previsto quando há orçamento", () => {
    expect(render(0)).not.toContain("Previsto");
    expect(render(50000)).toContain("Previsto");
  });
});
