import { describe, expect, it } from "vitest";
import { dateForNfeMonth, notesWithNfeKey, parseNfeKey } from "@/modules/expenses/nfe-key";

function dv(first43: string) {
  let sum = 0;
  let w = 2;
  for (let i = first43.length - 1; i >= 0; i--) {
    sum += Number(first43[i]) * w;
    w = w === 9 ? 2 : w + 1;
  }
  const r = sum % 11;
  return r < 2 ? 0 : 11 - r;
}
// SP, 2025-03, CNPJ 11222333000181, modelo 65, série 001, nº 123456, tpEmis 1, cNF 87654321
const base = "35" + "2503" + "11222333000181" + "65" + "001" + "000123456" + "1" + "87654321";
const key = base + dv(base);

describe("parseNfeKey", () => {
  it("lê uma chave válida", () => {
    expect(parseNfeKey(key)).toEqual({
      ok: true,
      data: { key, uf: "SP", cnpj: "11222333000181", model: "65", number: 123456, issueMonth: "2025-03" },
    });
  });

  it("aceita espaços e pontos", () => {
    const spaced = key.replace(/(\d{4})/g, "$1 ");
    const dotted = key.replace(/(\d{4})/g, "$1.");
    expect(parseNfeKey(spaced).ok).toBe(true);
    expect(parseNfeKey(dotted).ok).toBe(true);
  });

  it("rejeita dígito verificador errado", () => {
    const wrong = key.slice(0, 43) + ((Number(key[43]) + 1) % 10);
    expect(parseNfeKey(wrong).ok).toBe(false);
  });

  it("rejeita 43 e 45 dígitos", () => {
    expect(parseNfeKey(key.slice(0, 43)).ok).toBe(false);
    expect(parseNfeKey(key + "0").ok).toBe(false);
  });

  it("rejeita texto com letras", () => {
    expect(parseNfeKey(`NFe${key}`).ok).toBe(false);
  });

  it("rejeita UF inexistente e mês inválido", () => {
    const badUf = "99" + base.slice(2);
    expect(parseNfeKey(badUf + dv(badUf)).ok).toBe(false);
    const badMonth = "35" + "2513" + base.slice(6);
    expect(parseNfeKey(badMonth + dv(badMonth)).ok).toBe(false);
  });

  it("lê a chave da URL do QR da NFC-e", () => {
    const url = `https://www.nfce.fazenda.sp.gov.br/qrcode?p=${key}|2|1|1|ABCDEF0123`;
    const res = parseNfeKey(url);
    expect(res.ok && res.data.key).toBe(key);
  });

  it("rejeita URL sem chave", () => {
    expect(parseNfeKey("https://example.com/qrcode?x=1").ok).toBe(false);
    expect(parseNfeKey("https://example.com/qrcode?p=123|2|1").ok).toBe(false);
  });
});

const key2 = key.replace(/.$/, (d) => String((Number(d) + 1) % 10));

it("dateForNfeMonth mantém o dia dentro do mês da nota e usa dia 1 fora dele", () => {
  expect(dateForNfeMonth("2025-03-17", "2025-03")).toBe("2025-03-17");
  expect(dateForNfeMonth("2026-10-27", "2025-03")).toBe("2025-03-01");
  expect(dateForNfeMonth("", "2025-03")).toBe("2025-03-01");
});

it("notesWithNfeKey substitui a chave antiga e preserva o texto", () => {
  expect(notesWithNfeKey("", key)).toBe(`NF-e ${key}`);
  expect(notesWithNfeKey(`Obs · NF-e ${key}`, key2)).toBe(`Obs · NF-e ${key2}`);
  expect(notesWithNfeKey(`NF-e ${key}`, key2)).toBe(`NF-e ${key2}`);
  expect(notesWithNfeKey("Obs", key)).toBe(`Obs · NF-e ${key}`);
});
