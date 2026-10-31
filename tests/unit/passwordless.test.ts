import { describe, expect, it } from "vitest";
import { buildAuthCallbackUrl } from "@/modules/auth/passwordless";

describe("buildAuthCallbackUrl", () => {
  it("retorna url base de callback quando next não é especificado ou é padrão", () => {
    expect(buildAuthCallbackUrl("https://construlink.app")).toBe("https://construlink.app/auth/callback");
    expect(buildAuthCallbackUrl("https://construlink.app", "/obras")).toBe("https://construlink.app/auth/callback");
  });

  it("anexa o parâmetro next codificado quando destino específico for informado", () => {
    expect(buildAuthCallbackUrl("https://construlink.app", "/obras/123/despesas")).toBe(
      "https://construlink.app/auth/callback?next=%2Fobras%2F123%2Fdespesas",
    );
  });
});
