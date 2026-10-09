import { beforeEach, describe, expect, it, vi } from "vitest";

const resetPasswordForEmail = vi.fn(async () => ({}));
let forwardedFor = "10.0.0.1";
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": forwardedFor }) }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => ({ auth: { resetPasswordForEmail } }) }));

import { requestPasswordRecoveryAction } from "@/modules/auth/actions";

const form = (email: string) => {
  const body = new FormData();
  body.set("email", email);
  return body;
};

describe("limite da recuperação de senha", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    resetPasswordForEmail.mockClear();
  });

  it("não deixa terceiros travarem a recuperação de um e-mail: a chave é a origem, não o e-mail", async () => {
    forwardedFor = "10.9.9.9";
    for (let i = 0; i < 6; i++) await requestPasswordRecoveryAction({}, form("vitima@exemplo.com"));
    expect(resetPasswordForEmail).toHaveBeenCalledTimes(5);

    resetPasswordForEmail.mockClear();
    forwardedFor = "10.1.1.1";
    await requestPasswordRecoveryAction({}, form("vitima@exemplo.com"));
    expect(resetPasswordForEmail).toHaveBeenCalledTimes(1);
  });

  it("trocar o primeiro valor do X-Forwarded-For não fura o limite: vale o endereço que o proxy viu", async () => {
    for (let i = 0; i < 6; i++) {
      forwardedFor = `203.0.113.${i}, 10.7.7.7`;
      await requestPasswordRecoveryAction({}, form(`outro${i}@exemplo.com`));
    }
    expect(resetPasswordForEmail).toHaveBeenCalledTimes(5);
  });
});
