/** Destino pós-login/callback: só caminho do próprio site; qualquer outra coisa vira /obras (evita open redirect). */
export function safeNextPath(value: string | null | undefined, origin: string): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/obras";
  try {
    const url = new URL(value, origin);
    return url.origin === origin ? `${url.pathname}${url.search}${url.hash}` : "/obras";
  } catch {
    return "/obras";
  }
}
