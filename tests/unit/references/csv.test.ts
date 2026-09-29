import { describe, expect, it } from "vitest";
import { parseReferenceCsv } from "../../../src/modules/references/csv";

describe("parseReferenceCsv", () => {
  it("parses the documented semicolon format and converts prices to exact cents", () => {
    const parsed = parseReferenceCsv(
      "código;descrição;unidade;preço unitário\nSINAPI-001;Concreto usinado;M3;1.234,56\n",
    );

    expect(parsed.errors).toEqual([]);
    expect(parsed.items).toEqual([
      { code: "SINAPI-001", description: "Concreto usinado", unit: "M3", unitPriceCents: "123456" },
    ]);
  });

  it("rejects duplicate item codes in the same version", () => {
    const parsed = parseReferenceCsv(
      "code,description,unit,unit_price\nA,First,UN,1\nA,Second,UN,2\n",
    );

    expect(parsed.items).toHaveLength(0);
    expect(parsed.errors).toContainEqual(expect.objectContaining({ row: 3, code: "duplicate_code" }));
  });

  it("rejects prices with fractions smaller than one cent and formula injection", () => {
    const parsed = parseReferenceCsv(
      'code,description,unit,unit_price\n=WEBSERVICE(x),=1+1,UN,"1,001"\n',
    );

    expect(parsed.items).toHaveLength(0);
    expect(parsed.errors.map(({ code }) => code)).toEqual(expect.arrayContaining([
      "formula_like_text",
      "invalid_price",
    ]));
  });

  it("rejects control characters before data reaches stricter database constraints", () => {
    const parsed = parseReferenceCsv('code,description,unit,unit_price\nA,"item\tcom tab",UN,1.00\n');
    expect(parsed.items).toEqual([]);
    expect(parsed.errors).toContainEqual(expect.objectContaining({ row: 2, code: "invalid_description" }));
  });

  it("supports long official composition descriptions", () => {
    const description = "D".repeat(400);
    const parsed = parseReferenceCsv(`code;description;unit;unit_price\nA;${description};M2;1,00`);

    expect(parsed.errors).toEqual([]);
    expect(parsed.items[0]?.description).toBe(description);
  });

  it("supports quoted delimiters and rejects malformed quoting", () => {
    const valid = parseReferenceCsv(
      'code;description;unit;unit_price\nA;"Concreto; usinado";M3;10,00\n',
    );
    expect(valid.items[0]?.description).toBe("Concreto; usinado");

    const invalid = parseReferenceCsv('code,description,unit,unit_price\nA,"broken,UN,1,00\n');
    expect(invalid.errors[0]?.code).toBe("malformed_csv");
  });

  it("rejects empty and over-limit datasets", () => {
    expect(parseReferenceCsv("code,description,unit,unit_price\n").errors[0]?.code).toBe("empty_dataset");
    expect(parseReferenceCsv("x".repeat(4 * 1024 * 1024 + 1)).errors[0]?.code).toBe("file_too_large");
  });
});
