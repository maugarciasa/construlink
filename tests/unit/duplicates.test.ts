import { describe, expect, it } from "vitest";
import { isPossibleDuplicate } from "@/modules/expenses/duplicates";

const base = { amountCents: 25000, occurredOn: "2026-10-10", counterparty: "Casa do Construtor" };

describe("isPossibleDuplicate", () => {
  it("mesmo valor, mesmo dia, mesmo fornecedor", () => expect(isPossibleDuplicate(base, { ...base })).toBe(true));
  it("fornecedor escrito diferente (caixa, acento, sufixo)", () => {
    expect(isPossibleDuplicate(base, { ...base, counterparty: "casa do construtor ltda" })).toBe(true);
    expect(isPossibleDuplicate({ ...base, counterparty: "Mármores São João" }, { ...base, counterparty: "marmores sao joao" })).toBe(true);
  });
  it("até 3 dias de diferença com fornecedor igual", () => {
    expect(isPossibleDuplicate(base, { ...base, occurredOn: "2026-10-13" })).toBe(true);
    expect(isPossibleDuplicate(base, { ...base, occurredOn: "2026-10-14" })).toBe(false);
    expect(isPossibleDuplicate(base, { ...base, occurredOn: "2026-09-30" })).toBe(false);
  });
  it("sem fornecedor em um dos lados exige o mesmo dia", () => {
    expect(isPossibleDuplicate({ ...base, counterparty: null }, { ...base })).toBe(true);
    expect(isPossibleDuplicate({ ...base, counterparty: null }, { ...base, occurredOn: "2026-10-11" })).toBe(false);
  });
  it("valor diferente nunca é duplicidade", () => expect(isPossibleDuplicate(base, { ...base, amountCents: 25001 })).toBe(false));
  it("fornecedores diferentes não são duplicidade, mesmo com valor e dia iguais", () => {
    expect(isPossibleDuplicate(base, { ...base, counterparty: "Depósito Silva" })).toBe(false);
  });
});
