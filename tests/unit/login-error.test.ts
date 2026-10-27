import { describe, expect, it } from "vitest";
import { loginErrorMessage } from "@/modules/auth/login-error";

describe("loginErrorMessage", () => {
  it.each([
    [{ code: "email_not_confirmed" }, "Confirme seu e-mail antes de entrar. Procure a mensagem de confirmação na sua caixa de entrada."],
    [{ code: "over_request_rate_limit" }, "Muitas tentativas. Aguarde alguns minutos e tente de novo."],
    [{ status: 429 }, "Muitas tentativas. Aguarde alguns minutos e tente de novo."],
    [{ name: "AuthRetryableFetchError", status: 0 }, "Sem conexão com o servidor. Verifique a internet e tente de novo."],
    [{ code: "invalid_credentials" }, "E-mail ou senha inválidos. Verifique suas credenciais."],
    [{ message: "Invalid login credentials" }, "E-mail ou senha inválidos. Verifique suas credenciais."],
    [{ code: "unknown" }, "Não foi possível entrar. Tente novamente."],
  ])("maps %j", (error, expected) => {
    expect(loginErrorMessage(error)).toBe(expected);
  });
});
