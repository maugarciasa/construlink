import { describe, expect, it } from "vitest";
import { validationText } from "@/modules/shared/field-validation";

const field = (type: string, flag: string, extra: object = {}) =>
  ({ type, validity: { [flag]: true } as unknown as ValidityState, validationMessage: "do navegador", ...extra });

describe("validationText", () => {
  it.each([
    [field("text", "valueMissing"), "Preencha este campo."],
    [field("date", "valueMissing"), "Informe a data."],
    [field("radio", "valueMissing"), "Escolha uma opção."],
    [field("file", "valueMissing"), "Escolha um arquivo."],
    [field("email", "typeMismatch"), "Informe um e-mail válido."],
    [field("password", "tooShort", { minLength: 8 }), "Use pelo menos 8 caracteres."],
    [field("number", "rangeOverflow", { max: "100" }), "O máximo é 100."],
    [field("number", "rangeUnderflow", { min: "0" }), "O mínimo é 0."],
    [field("number", "badInput"), "Digite só números."],
    [field("date", "rangeOverflow"), "Essa data ainda não chegou."],
    [field("text", "customError"), "do navegador"],
    [field("text", "patternMismatch"), "Confira este campo."],
  ])("caso %#", (input, expected) => {
    expect(validationText(input)).toBe(expected);
  });
});
