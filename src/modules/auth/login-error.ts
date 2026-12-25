/** Mensagem do login a partir do erro do Supabase Auth. `code` é o contrato estável; o texto em inglês é só fallback de servidores antigos. */
export function loginErrorMessage(error: { code?: string; name?: string; status?: number; message?: string }): string {
  const code = error.code;
  if (code === "email_not_confirmed") return "Confirme seu e-mail antes de entrar. Procure a mensagem de confirmação na sua caixa de entrada.";
  if (code === "over_request_rate_limit" || code === "over_email_send_rate_limit" || error.status === 429) {
    return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
  }
  if (error.name === "AuthRetryableFetchError") return "Sem conexão com o servidor. Verifique a internet e tente de novo.";
  if (code === "invalid_credentials" || /invalid login credentials/i.test(error.message ?? "")) {
    return "E-mail ou senha inválidos. Verifique suas credenciais.";
  }
  return "Não foi possível entrar. Tente novamente.";
}

/** Senha que o Auth recusou por ser fraca (cadastro e troca de senha); null para qualquer outro erro. */
export function weakPasswordMessage(error: { code?: string; message?: string }): string | null {
  if (error.code !== "weak_password") return null;
  const minimum = /at least (\d+) characters/i.exec(error.message ?? "")?.[1];
  return minimum ? `A senha deve ter pelo menos ${minimum} caracteres.` : "Essa senha é fácil de adivinhar. Escolha outra, mais longa.";
}
