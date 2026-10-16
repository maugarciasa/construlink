import { describe, expect, it } from "vitest";
import { groupProfessionals, normalizeName } from "@/modules/professionals/group";

const exp = (counterparty: string | null, amount_cents: number, paid: boolean, paid_cents = paid ? amount_cents : 0) => ({ counterparty, amount_cents, paid, paid_cents });

describe("normalizeName", () => {
  it("apara, junta espaços e ignora maiúsculas e acentos de caixa", () => {
    expect(normalizeName("  João   da Silva ")).toBe(normalizeName("joão da silva"));
    expect(normalizeName("JOÃO")).toBe(normalizeName("João"));
  });
  it("não junta nomes com acento diferente", () => {
    expect(normalizeName("José")).not.toBe(normalizeName("Jose"));
  });
});

describe("groupProfessionals", () => {
  it("agrupa por nome normalizado e soma pago e a pagar", () => {
    const rows = groupProfessionals(
      [exp("Pedreiro Zé", 10000, true), exp(" pedreiro zé ", 5000, false), exp("PEDREIRO ZÉ", 2500, true)],
      [],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ paidCents: 12500, dueCents: 5000, totalCents: 17500, agreement: null, balanceCents: null });
  });

  it("mantém o nome mais comum", () => {
    expect(groupProfessionals([exp("ZÉ", 1, true), exp("Zé", 1, true), exp("Zé", 1, true)], [])[0].name).toBe("Zé");
  });

  it("no empate escolhe o mesmo nome em qualquer ordem de entrada", () => {
    const tie = [exp("ZÉ", 1, true), exp("Zé", 1, true)];
    expect(groupProfessionals(tie, [])[0].name).toBe("ZÉ");
    expect(groupProfessionals([...tie].reverse(), [])[0].name).toBe("ZÉ");
    const lower = [exp("zé pedreiro", 1, true), exp("Zé Pedreiro", 1, true)];
    expect(groupProfessionals(lower, [])[0].name).toBe("Zé Pedreiro");
    expect(groupProfessionals([...lower].reverse(), [])[0].name).toBe("Zé Pedreiro");
  });

  it("no empate prefere o nome do combinado", () => {
    const agreement = [{ id: "a1", name: " Zé ", agreed_cents: 100, kind: "diaria" }];
    const tie = [exp("ZÉ", 1, true), exp("Zé", 1, true)];
    expect(groupProfessionals(tie, agreement)[0].name).toBe("Zé");
    expect(groupProfessionals([...tie].reverse(), agreement)[0].name).toBe("Zé");
  });

  it("calcula saldo = combinado - pago - a pagar", () => {
    const rows = groupProfessionals(
      [exp("Ana", 30000, true), exp("ana", 20000, false)],
      [{ id: "a1", name: "Ana", agreed_cents: 100000, kind: "empreitada" }],
    );
    expect(rows[0].agreement).toEqual({ id: "a1", agreedCents: 100000, kind: "empreitada" });
    expect(rows[0].balanceCents).toBe(50000);
  });

  it("saldo fica negativo quando passa do combinado", () => {
    const rows = groupProfessionals([exp("Ana", 150000, true)], [{ id: "a1", name: "ana", agreed_cents: 100000, kind: "diaria" }]);
    expect(rows[0].balanceCents).toBe(-50000);
  });

  it("lista combinado sem despesas, com saldo cheio", () => {
    const rows = groupProfessionals([], [{ id: "a1", name: "Bia", agreed_cents: 8000, kind: "diaria" }]);
    expect(rows).toEqual([
      { key: normalizeName("Bia"), name: "Bia", paidCents: 0, dueCents: 0, totalCents: 0, agreement: { id: "a1", agreedCents: 8000, kind: "diaria" }, balanceCents: 8000 },
    ]);
  });

  it("junta despesas sem nome numa linha própria, por último", () => {
    const rows = groupProfessionals([exp(null, 100, true), exp("  ", 200, false), exp("Ana", 1, true)], []);
    expect(rows.map((r) => r.name)).toEqual(["Ana", "Sem nome informado"]);
    expect(rows[1]).toMatchObject({ paidCents: 100, dueCents: 200, agreement: null });
  });

  it("ordena por nome em pt-BR", () => {
    const rows = groupProfessionals([exp("Óscar", 1, true), exp("Ana", 1, true), exp("Zeca", 1, true)], []);
    expect(rows.map((r) => r.name)).toEqual(["Ana", "Óscar", "Zeca"]);
  });
});

describe("groupProfessionals com pagamento parcial", () => {
  it("pago é o efetivo e a pagar é o saldo da despesa parcial", () => {
    const [row] = groupProfessionals([exp("Pedreiro Zé", 15_000_000, false, 3_000_000), exp("Pedreiro Zé", 5000, true)], []);
    expect(row).toMatchObject({ paidCents: 3_005_000, dueCents: 12_000_000, totalCents: 15_005_000 });
  });
});
