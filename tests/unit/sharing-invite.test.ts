import { describe, expect, it, vi } from "vitest";
import { acceptInviteErrorMessage, formatTimestampBR, inviteAcceptedNotice, invitePath, inviteUrl, memberLabel, READ_ONLY_ERROR, ROLE_LABEL } from "@/modules/sharing/invite";
import { safeNextPath } from "@/lib/safe-next-path";
import { acceptInvite } from "@/modules/sharing/service";
import type { Db } from "@/modules/shared/result";

const TOKEN = "3f1c2b8e-6a4d-4c3b-9e2f-1a2b3c4d5e6f";

describe("invite helpers", () => {
  it("monta caminho e URL completa do convite", () => {
    expect(invitePath(TOKEN)).toBe(`/convite/${TOKEN}`);
    expect(inviteUrl("https://app.example", TOKEN)).toBe(`https://app.example/convite/${TOKEN}`);
    expect(inviteUrl("https://app.example/", TOKEN)).toBe(`https://app.example/convite/${TOKEN}`);
  });

  it("traduz os erros de accept_work_invite", () => {
    expect(acceptInviteErrorMessage({ code: "P0001", message: "Convite expirado." })).toMatch(/expirou/);
    expect(acceptInviteErrorMessage({ code: "P0001", message: "Convite já foi usado." })).toMatch(/já foi usado/);
    expect(acceptInviteErrorMessage({ code: "P0002", message: "Convite não encontrado." })).toMatch(/inválido ou cancelado/);
    expect(acceptInviteErrorMessage({ code: "P0001", message: "Este convite foi enviado para outro e-mail." })).toMatch(/outro e-mail/);
    expect(acceptInviteErrorMessage({ code: "28000", message: "x" })).toMatch(/Entre/);
    expect(acceptInviteErrorMessage({ code: "XX000", message: "boom" })).toBe("Não foi possível aceitar o convite. Tente de novo.");
  });

  it("nomeia membros sem expor dados de outra conta", () => {
    expect(memberLabel(0)).toBe("Pessoa 1");
    expect(memberLabel(2)).toBe("Pessoa 3");
  });

  it("formata data de timestamp no fuso de São Paulo", () => {
    expect(formatTimestampBR("2026-10-08T02:00:00Z")).toBe("07/10/2026");
    expect(formatTimestampBR("2026-10-08T03:00:00+00:00")).toBe("08/10/2026");
  });

  it("rotula os papéis e avisa conforme o papel do convite aceito", () => {
    expect(ROLE_LABEL).toEqual({ viewer: "Acompanhar (somente leitura)", launcher: "Lançar despesas" });
    expect(inviteAcceptedNotice("viewer")).toBe("Convite aceito. Você pode ver esta obra, mas não editar.");
    expect(inviteAcceptedNotice("launcher")).toMatch(/lançar despesas/);
  });

  it("mensagem de somente leitura em português", () => {
    expect(READ_ONLY_ERROR).toBe("Você tem acesso somente para leitura nesta obra.");
  });
});

describe("safeNextPath", () => {
  const origin = "https://app.example";
  it("aceita caminho interno e preserva query", () => {
    expect(safeNextPath(`/convite/${TOKEN}`, origin)).toBe(`/convite/${TOKEN}`);
    expect(safeNextPath("/obras/x?a=1", origin)).toBe("/obras/x?a=1");
  });
  it("recusa destino externo ou malformado", () => {
    for (const value of [null, "", "https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "obras"]) {
      expect(safeNextPath(value, origin)).toBe("/obras");
    }
  });
});

describe("acceptInvite parsing", () => {
  it("normaliza token em maiúsculas ou com espaços", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: "obra-1", error: null });
    const maybeSingle = vi.fn().mockResolvedValue({ data: null });
    const select = vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle }) });
    const from = vi.fn().mockReturnValue({ select });
    const db = { rpc, from } as unknown as Db;
    const res = await acceptInvite(db, `  ${TOKEN.toUpperCase()}  `);
    expect(res).toEqual({ ok: true, data: { workId: "obra-1" } });
    expect(rpc).toHaveBeenCalledWith("accept_work_invite", { p_token: TOKEN.toLowerCase() });
  });
});
