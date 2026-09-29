import { describe, expect, it } from "vitest";
import { rowsToCsv, spreadsheetText } from "../../src/modules/exports/format";

describe("owner export formatting", () => {
  it("neutralizes spreadsheet formulas only in text fields", () => {
    expect(spreadsheetText("=1+1")).toBe("'=1+1");
    expect(spreadsheetText("\t@SUM(A1:A2)")).toBe("'\t@SUM(A1:A2)");
    expect(spreadsheetText("Concreto")).toBe("Concreto");
  });

  it("keeps exact negative cents numeric and quotes CSV delimiters and line breaks", () => {
    const result = rowsToCsv(
      ["descricao", "amount_cents"],
      [{ descricao: "Tijolo,\ncerâmico", amount_cents: "-9007199254740993" }],
      new Set(["amount_cents"]),
    );
    expect(result).toBe('\uFEFFdescricao;amount_cents\r\n"Tijolo,\ncerâmico";-9007199254740993');
  });

  it("exports the same textual value safely when it begins with a formula marker", () => {
    const result = rowsToCsv(["name"], [{ name: "=HYPERLINK(\"https://bad.invalid\")" }]);
    expect(result).toBe('\uFEFFname\r\n"\'=HYPERLINK(""https://bad.invalid"")"');
  });

  it("keeps every row in a large filtered-list export", () => {
    const rows = Array.from({ length: 1501 }, (_, index) => ({ id: String(index + 1), label: `Linha ${index + 1}` }));
    const csv = rowsToCsv(["id", "label"], rows);
    expect(csv.split("\r\n")).toHaveLength(1502);
    expect(csv).toContain("1501;Linha 1501");
  });
});
