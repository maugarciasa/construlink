/**
 * CSP for one response. Scripts run only with the request's nonce: Next.js reads it from this
 * header and puts it on its own scripts. Styles keep 'unsafe-inline', since React style
 * attributes cannot carry a nonce.
 */
export function contentSecurityPolicy({ nonce, supabaseUrl, dev }: { nonce: string; supabaseUrl: string; dev: boolean }) {
  const supabase = new URL(supabaseUrl).origin;
  return [
    "default-src 'self'",
    "frame-ancestors 'none'",
    `connect-src 'self' ${supabase}`,
    `img-src 'self' data: blob: ${supabase}`,
    // React uses eval only in development, for its error stacks.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // 'strict-dynamic' drops 'self' from script-src, which the service worker would fall back to.
    "worker-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
