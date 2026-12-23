import { describe, expect, it } from "vitest";
import { reportExport } from "@/modules/reports/params";

const empty = { de: "", ate: "", categoria: "", situacao: "" };

describe("reportExport", () => {
  it("leva só os filtros preenchidos e o formato", () => {
    const report = reportExport("obra", { ...empty, de: "2026-01", situacao: "pagas" });
    expect(report.ok && report.href("pdf")).toBe("/api/obras/obra/export?format=pdf&de=2026-01&situacao=pagas");
  });

  it("sem filtro, pede o período todo", () => {
    const report = reportExport("obra", empty);
    expect(report.ok && report.href("xlsx")).toBe("/api/obras/obra/export?format=xlsx");
  });

  it("não gera link para um período invertido", () => {
    expect(reportExport("obra", { ...empty, de: "2026-10", ate: "2026-01" })).toEqual({ ok: false, error: "O mês inicial deve vir antes do final." });
  });
});
