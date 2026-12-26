import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MIN_PASSWORD_LENGTH } from "../../src/modules/auth/password-policy";
import { signUpSchema } from "../../src/modules/auth/schemas";

describe("signUpSchema", () => {
  it("aceita credenciais válidas com senha no tamanho mínimo", () => {
    const result = signUpSchema.safeParse({
      email: "novo@construlink.local",
      password: "aaaaaa111111",
      confirmation: "aaaaaa111111",
    });
    expect(result.success).toBe(true);
  });

  it("rejeita e-mail malformado", () => {
    const result = signUpSchema.safeParse({
      email: "email-invalido",
      password: "aaaaaa111111",
      confirmation: "aaaaaa111111",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toMatch(/e-mail/i);
    }
  });

  it("rejeita senha abaixo do mínimo", () => {
    const result = signUpSchema.safeParse({
      email: "novo@construlink.local",
      password: "a1b2c3d4e5f",
      confirmation: "a1b2c3d4e5f",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toMatch(/12 caracteres/i);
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
  it("é o mesmo que o Auth exige em supabase/config.toml", () => {
    const configured = /^minimum_password_length\s*=\s*(\d+)/m.exec(readFileSync("supabase/config.toml", "utf8"))?.[1];
    expect(MIN_PASSWORD_LENGTH).toBe(Number(configured));
  });
});
