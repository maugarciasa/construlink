import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/modules/auth/auth-card", () => ({
  AuthCard: ({ next }: { next?: string }) => React.createElement("div", { "data-testid": "auth-card", "data-next": next ?? "" }),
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

  it("passes an internal invite next to the form and explains the invite", async () => {
    const next = "/convite/3f1c2b8e-6a4d-4c3b-9e2f-1a2b3c4d5e6f";
    const html = renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve({ next }) }));
    expect(html).toContain(`data-next="${next}"`);
    expect(html).toContain("Você recebeu um convite para ver uma obra");
    expect(html).toContain("se o cadastro estiver aberto");
  });

  it("drops an external next (open redirect)", async () => {
    const html = renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve({ next: "//evil.example/convite/x" }) }));
    expect(html).toContain('data-next="/obras"');
    expect(html).not.toContain("convite para ver uma obra");
  });

  it("ignores a repeated next (?next=a&next=b) instead of crashing", async () => {
    const html = renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve({ next: ["/convite/a", "/convite/b"] }) }));
    expect(html).toContain('data-next=""');
  });
});
