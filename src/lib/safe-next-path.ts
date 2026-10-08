const FALLBACK = "/obras";
const CHECK_BASE = "http://app.invalid";
// barra invertida e caracteres de controle (o parser de URL descarta tab/quebra de linha)
const UNSAFE_INPUT = /[\\\u0000-\u001f\u007f]/;

/** Destino pós-login/callback: só caminho do próprio site; qualquer outra coisa vira /obras (evita open redirect). */
export function safeNextPath(value: string | null | undefined, origin: string): string {
  if (!value || !value.startsWith("/") || UNSAFE_INPUT.test(value)) return FALLBACK;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin) return FALLBACK;
    const result = `${url.pathname}${url.search}${url.hash}`;
    // A normalização pode transformar "/.//x" ou "/a/..//x" em "//x", que o navegador lê como outro host.
    if (result.startsWith("//") || /%5c/i.test(url.pathname)) return FALLBACK;
    if (new URL(result, CHECK_BASE).origin !== CHECK_BASE) return FALLBACK;
    return result;
  } catch {
    return FALLBACK;
  }
}
