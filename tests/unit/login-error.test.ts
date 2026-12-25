import { describe, expect, it } from "vitest";
import { loginErrorMessage, weakPasswordMessage } from "@/modules/auth/login-error";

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

describe("weakPasswordMessage", () => {
  it("mostra o mínimo que o servidor exige, mesmo diferente do app", () => {
    expect(weakPasswordMessage({ code: "weak_password", message: "Password should be at least 16 characters." })).toBe("A senha deve ter pelo menos 16 caracteres.");
  });

  it("pede outra senha quando a recusa não é por tamanho", () => {
    expect(weakPasswordMessage({ code: "weak_password", message: "Password is known to be weak and easy to guess" })).toContain("Escolha outra");
  });

  it("ignora os outros erros", () => {
    expect(weakPasswordMessage({ code: "same_password", message: "x" })).toBeNull();
  });
});
