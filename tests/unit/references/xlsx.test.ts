import { Workbook } from "exceljs";
import { describe, expect, it } from "vitest";
import { parseReferenceFile } from "../../../src/modules/references/file";

async function workbookBytes(build: (workbook: Workbook) => void): Promise<Uint8Array> {
  const workbook = new Workbook();
  build(workbook);
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

function addReferenceSheet(workbook: Workbook, name: string, description: string, price = 1234.56) {
  const sheet = workbook.addWorksheet(name);
  sheet.addRow(["SINAPI - referência"]);
  sheet.addRow(["Código", "Descrição da Composição", "Unid.", "Custo Total (R$)"]);
  sheet.addRow(["SINAPI-001", description, "M3", price]);
  return sheet;
}

describe("parseReferenceFile XLSX", () => {
  it("finds the official-style header after title rows and converts numeric prices to cents", async () => {
    const bytes = await workbookBytes((workbook) => addReferenceSheet(workbook, "Composições", "Concreto usinado"));
    const parsed = await parseReferenceFile("sinapi.xlsx", bytes);

    expect(parsed.errors).toEqual([]);
    expect(parsed.selectedWorksheet).toBe("Composições");
    expect(parsed.items).toEqual([
      { code: "SINAPI-001", description: "Concreto usinado", unit: "M3", unitPriceCents: "123456" },
    ]);
  });

  it("reads a CAIXA SINAPI input sheet using the selected UF price column", async () => {
    const bytes = await workbookBytes((workbook) => {
      const sheet = workbook.addWorksheet("ISD");
      sheet.addRow(["Relatório de Insumos"]);
      sheet.addRow([]);
      sheet.addRow(["Classificação", "Código do Insumo", "Descrição do Insumo", "Unidade", "Origem de Preço", "AC", "SP"]);
      sheet.addRow(["1", "000001", "Cimento Portland", "KG", "Coletado", 999.99, 50.25]);
    });

    const parsed = await parseReferenceFile("sinapi.xlsx", bytes, "ISD", "SP");

    expect(parsed.errors).toEqual([]);
    expect(parsed.items).toEqual([
      { code: "000001", description: "Cimento Portland", unit: "KG", unitPriceCents: "5025" },
    ]);
  });

  it("reads grouped composition prices by UF and ignores formulas outside imported fields", async () => {
    const bytes = await workbookBytes((workbook) => {
      const sheet = workbook.addWorksheet("CSD");
      sheet.addRow(["SINAPI - Composições"]);
      sheet.addRow([]);
      sheet.addRow(["", "", "", "", "AC", "", "SP"]);
      sheet.addRow(["Grupo", "Código da Composição", "Descrição", "Unidade", "Custo (R$)", "%AS", "Custo (R$)", "%AS"]);
      sheet.addRow([{ formula: "1+1", result: 2 }, "000001", "Concreto usinado", "M3", 100, 0, 200, 0]);
    });

    const parsed = await parseReferenceFile("sinapi.xlsx", bytes, "CSD", "SP");

    expect(parsed.errors).toEqual([]);
    expect(parsed.items).toEqual([
      { code: "000001", description: "Concreto usinado", unit: "M3", unitPriceCents: "20000" },
    ]);
  });

  it("reports official rows without a positive price and excludes them from the import", async () => {
    const bytes = await workbookBytes((workbook) => {
      const sheet = workbook.addWorksheet("ISD");
      sheet.addRow(["Relatório de Insumos"]);
      sheet.addRow(["Classificação", "Código do Insumo", "Descrição do Insumo", "Unidade", "Origem de Preço", "SP"]);
      sheet.addRow(["1", "000001", "Cimento Portland", "KG", "Coletado", 50.25]);
      sheet.addRow(["1", "000002", "Areia média", "M3", "Coletado", 0]);
      sheet.addRow(["1", "000003", "Brita", "M3", "Sem preço", null]);
    });

    const parsed = await parseReferenceFile("sinapi.xlsx", bytes, "ISD", "SP");

    expect(parsed.items.map((item) => item.code)).toEqual(["000001"]);
    expect(parsed.unpricedRowCount).toBe(2);
  });

  it("requires explicit sheet choice when a workbook has multiple matching sheets", async () => {
    const bytes = await workbookBytes((workbook) => {
      addReferenceSheet(workbook, "Desonerado", "Preço desonerado", 100);
      addReferenceSheet(workbook, "Sem desoneração", "Preço integral", 120);
    });
    const preview = await parseReferenceFile("sinapi.xlsx", bytes);
    const selected = await parseReferenceFile("sinapi.xlsx", bytes, "Sem desoneração");

    expect(preview.errors[0]?.code).toBe("ambiguous_worksheet");
    expect(preview.worksheetNames).toEqual(["Desonerado", "Sem desoneração"]);
    expect(selected.items[0]?.unitPriceCents).toBe("12000");
  });

  it("rejects numeric XLSX prices with a fractional cent", async () => {
    const bytes = await workbookBytes((workbook) => addReferenceSheet(workbook, "Composições", "Concreto", 1.001));
    const parsed = await parseReferenceFile("sinapi.xlsx", bytes);
    expect(parsed.items).toEqual([]);
    expect(parsed.errors).toContainEqual(expect.objectContaining({ row: 2, code: "invalid_price" }));
  });

  it("rejects formulas and external hyperlinks anywhere in the workbook", async () => {
    const formulaBytes = await workbookBytes((workbook) => {
      const sheet = addReferenceSheet(workbook, "Composições", "Concreto");
      sheet.getCell("A5").value = { formula: "1+1", result: 2 };
    });
    const linkBytes = await workbookBytes((workbook) => {
      const sheet = addReferenceSheet(workbook, "Composições", "Concreto");
      sheet.getCell("A5").value = { text: "Fonte", hyperlink: "https://example.test/" };
    });

    expect((await parseReferenceFile("sinapi.xlsx", formulaBytes)).errors[0]?.code).toBe("formula_cell");
    expect((await parseReferenceFile("sinapi.xlsx", linkBytes)).errors[0]?.code).toBe("external_link");
  });

  it("accepts only CAIXA composition hyperlink formulas whose cached code matches", async () => {
    const officialCode = await workbookBytes((workbook) => {
      const sheet = workbook.addWorksheet("CSD");
      sheet.addRow(["Código", "Descrição da Composição", "Unid.", "Custo Total (R$)"]);
      sheet.addRow([{
        formula: 'HYPERLINK("#"&CELL("address",OFFSET(Analítico!$B$1,MATCH(123,Analítico!$B:$B,0)-1,3)),123)',
        result: 0,
      }, "Concreto usinado", "M3", 1234.56]);
    });
    const mismatchedCache = await workbookBytes((workbook) => {
      const sheet = workbook.addWorksheet("CSD");
      sheet.addRow(["Código", "Descrição da Composição", "Unid.", "Custo Total (R$)"]);
      sheet.addRow([{
        formula: 'HYPERLINK("#"&CELL("address",OFFSET(Analítico!$B$1,MATCH(123,Analítico!$B:$B,0)-1,3)),123)',
        result: 456,
      }, "Concreto usinado", "M3", 1234.56]);
    });

    const parsed = await parseReferenceFile("sinapi.xlsx", officialCode, "CSD");

    expect(parsed.errors).toEqual([]);
    expect(parsed.items[0]?.code).toBe("123");
    expect((await parseReferenceFile("sinapi.xlsx", mismatchedCache, "CSD")).errors[0]?.code).toBe("formula_cell");
  });

  it("allows only published CAIXA technical-sheet hyperlinks in source workbooks", async () => {
    const officialLink = await workbookBytes((workbook) => {
      addReferenceSheet(workbook, "Composições", "Concreto");
      const source = workbook.addWorksheet("Fonte");
      source.getCell("A1").value = {
        text: "Caderno técnico",
        hyperlink: "https://www.caixa.gov.br/Downloads/sinapi-cadernos-tecnicos/SINAPI-CT-TESTE.pdf",
      };
    });
    const untrustedLink = await workbookBytes((workbook) => {
      const sheet = addReferenceSheet(workbook, "Composições", "Concreto");
      sheet.getCell("A5").value = { text: "Fonte", hyperlink: "https://example.test/" };
    });

    expect((await parseReferenceFile("sinapi.xlsx", officialLink)).errors).toEqual([]);
    expect((await parseReferenceFile("sinapi.xlsx", untrustedLink)).errors[0]?.code).toBe("external_link");
  });

  it("rejects unsupported extensions, corrupt workbooks, and files above byte limits", async () => {
    expect((await parseReferenceFile("sinapi.xlsm", new Uint8Array())).errors[0]?.code).toBe("unsupported_file");
    expect((await parseReferenceFile("sinapi.xlsx", new Uint8Array([1, 2, 3, 4]))).errors[0]?.code).toBe("invalid_xlsx");
    expect((await parseReferenceFile("sinapi.xlsx", new Uint8Array(15 * 1024 * 1024 + 1))).errors[0]?.code).toBe("file_too_large");
  });
});
