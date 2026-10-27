import { describe, expect, it } from "vitest";
import { asLauncherInput, expenseFormToInput, paymentFormToInput } from "@/modules/expenses/form-input";

function form(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}

describe("expenseFormToInput", () => {
  it("converts BRL text to cents", () => {
    expect(expenseFormToInput(form({ workId: "w", categoryId: "c", occurredOn: "2026-10-07", amount: "1.234,56", description: "x" })).amountCents).toBe(123456);
  });
  it("yields NaN for unparsable amounts so Zod rejects them", () => {
    expect(expenseFormToInput(form({ amount: "abc" })).amountCents).toBeNaN();
    expect(expenseFormToInput(form({})).amountCents).toBeNaN();
  });
  it("omits id when blank", () => {
    expect(expenseFormToInput(form({ id: "" })).id).toBeUndefined();
  });
  it("defaults to paid with one installment", () => {
    const input = expenseFormToInput(form({}));
    expect(input.paid).toBe(true);
    expect(input.installments).toBe(1);
    expect(input.dueOn).toBeUndefined();
  });
  it("reads paid, dueOn and installments", () => {
    const input = expenseFormToInput(form({ paid: "0", dueOn: "2026-11-05", installments: "3" }));
    expect(input.paid).toBe(false);
    expect(input.dueOn).toBe("2026-11-05");
    expect(input.installments).toBe(3);
    expect(expenseFormToInput(form({ paid: "1" })).paid).toBe(true);
  });
  it("yields NaN installments for garbage so Zod rejects", () => {
    expect(expenseFormToInput(form({ installments: "x" })).installments).toBeNaN();
  });
});

describe("expenseFormToInput com pagamento parcial", () => {
  it("paid=p vira despesa parcial, não paga", () => {
    const input = expenseFormToInput(form({ paid: "p" }));
    expect(input.paid).toBe(false);
    expect(input.partial).toBe(true);
  });
  it("os casos antigos continuam iguais", () => {
    expect(expenseFormToInput(form({ paid: "0" }))).toMatchObject({ paid: false, partial: false });
    expect(expenseFormToInput(form({ paid: "1" }))).toMatchObject({ paid: true, partial: false });
    expect(expenseFormToInput(form({}))).toMatchObject({ paid: true, partial: false });
  });
});

describe("paymentFormToInput", () => {
  const base = { workId: "w", expenseId: "e", requestKey: "k", amount: "30.000,00", paidOn: "2026-10-10" };
  it("converte o valor para centavos e normaliza campos vazios", () => {
    const input = paymentFormToInput(form({ ...base, method: "", description: "", notes: "", correctsId: "" }));
    expect(input).toMatchObject({ workId: "w", expenseId: "e", requestKey: "k", amountCents: 3_000_000, paidOn: "2026-10-10" });
    expect(input.method).toBeUndefined();
    expect(input.correctsId).toBeUndefined();
  });
  it("repassa forma, etapa e correção", () => {
    const input = paymentFormToInput(form({ ...base, method: "pix", description: "Etapa 1", correctsId: "p1" }));
    expect(input).toMatchObject({ method: "pix", description: "Etapa 1", correctsId: "p1" });
  });
});

describe("asLauncherInput", () => {
  it("troca 'já paguei' por a pagar, vencendo na data da compra", () => {
    expect(asLauncherInput({ paid: true, occurredOn: "2026-10-07" })).toMatchObject({ paid: false, dueOn: "2026-10-07" });
  });
  it("preserva o vencimento informado", () => {
    expect(asLauncherInput({ paid: true, occurredOn: "2026-10-07", dueOn: "2026-11-15" })).toMatchObject({ paid: false, dueOn: "2026-11-15" });
  });
  it("parcial continua parcial, sem vencimento se vazio", () => {
    const out = asLauncherInput({ paid: true, partial: true, occurredOn: "2026-10-07", dueOn: "" });
    expect(out).toMatchObject({ paid: false, partial: true });
    expect(out.dueOn).toBeUndefined();
  });
  it("data da compra vazia não vira vencimento vazio", () => {
    expect(asLauncherInput({ paid: true, occurredOn: "" }).dueOn).toBeUndefined();
  });
});
