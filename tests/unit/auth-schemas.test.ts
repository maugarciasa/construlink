import { describe, expect, it } from "vitest";
import { MIN_PASSWORD_LENGTH, signUpSchema } from "../../src/modules/auth/schemas";

describe("signUpSchema", () => {
  it("aceita credenciais válidas com senha de 6+ caracteres", () => {
    const result = signUpSchema.safeParse({
      email: "novo@construlink.local",
      password: "123456",
      confirmation: "123456",
    });
    expect(result.success).toBe(true);
  });

  it("rejeita e-mail malformado", () => {
    const result = signUpSchema.safeParse({
      email: "email-invalido",
      password: "123456",
      confirmation: "123456",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toMatch(/e-mail/i);
    }
  });

  it("rejeita senha com menos de 6 caracteres", () => {
    const result = signUpSchema.safeParse({
      email: "novo@construlink.local",
      password: "12345",
      confirmation: "12345",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toMatch(/6 caracteres/i);
    }
  });

  it("rejeita quando a confirmação de senha não coincide", () => {
    const result = signUpSchema.safeParse({
      email: "novo@construlink.local",
      password: "SenhaSegura123!",
      confirmation: "OutraSenha123!",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toMatch(/não coincidem/i);
    }
  });
});

describe("MIN_PASSWORD_LENGTH", () => {
  it("expoe o minimo de senha do app", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(6);
  });
});
