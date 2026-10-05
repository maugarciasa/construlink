import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/modules/auth/forms", () => ({
  AuthCard: () => React.createElement("div", { "data-testid": "auth-card" }),
}));

import LoginPage from "../../src/app/entrar/page";

describe("LoginPage", () => {
  it("renders expired recovery message when recuperacao=expirada is in searchParams", async () => {
    const page = await LoginPage({
      searchParams: Promise.resolve({ recuperacao: "expirada" }),
    });
    const html = renderToStaticMarkup(page);

    expect(html).toContain("O link de recuperação de senha expirou ou é inválido");
    expect(html).toContain('role="alert"');
  });

  it("renders success alert when senha=atualizada is in searchParams", async () => {
    const page = await LoginPage({
      searchParams: Promise.resolve({ senha: "atualizada" }),
    });
    const html = renderToStaticMarkup(page);

    expect(html).toContain("Senha atualizada com sucesso!");
    expect(html).toContain('role="status"');
  });

  it("does not render recovery alert during regular access", async () => {
    const page = await LoginPage({
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(page);

    expect(html).not.toContain("O link de recuperação de senha expirou");
    expect(html).not.toContain("Senha atualizada com sucesso!");
  });
});
