export const READ_ONLY_ERROR = "Você tem acesso somente para leitura nesta obra.";

export const ROLE_LABEL = { viewer: "Acompanhar (somente leitura)", launcher: "Lançar despesas" } as const;
export type InviteRole = keyof typeof ROLE_LABEL;
export const inviteAcceptedNotice = (role: InviteRole) =>
  role === "launcher"
    ? "Convite aceito. Você pode lançar despesas nesta obra; orçamento e relatórios ficam com o dono."
    : "Convite aceito. Você pode ver esta obra, mas não editar.";

export const invitePath = (token: string) => `/convite/${token}`;

export const inviteUrl = (origin: string, token: string) => `${origin.replace(/\/+$/, "")}${invitePath(token)}`;

/** Sem service role não dá para ler o e-mail de outra conta: o dono vê "Pessoa N". */
export const memberLabel = (index: number) => `Pessoa ${index + 1}`;

const ASK_NEW = "Peça um link novo a quem compartilhou a obra.";

export function acceptInviteErrorMessage(error: { code?: string; message?: string }): string {
  const message = error.message ?? "";
  if (error.code === "28000") return "Entre na sua conta para aceitar o convite.";
  if (message.includes("expirado")) return `Este convite expirou. ${ASK_NEW}`;
  if (message.includes("usado")) return `Este convite já foi usado. ${ASK_NEW}`;
  if (message.includes("outro e-mail")) return "Este convite foi enviado para outro e-mail. Entre com a conta desse e-mail ou peça um link novo a quem compartilhou.";
  if (error.code === "P0002") return `Convite inválido ou cancelado. ${ASK_NEW}`;
  return "Não foi possível aceitar o convite. Tente de novo.";
}

const SP_DATE = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

/** Data (dd/mm/aaaa) de um timestamp do banco, no fuso de São Paulo. */
export const formatTimestampBR = (timestamp: string) => SP_DATE.format(new Date(timestamp));
