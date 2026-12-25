import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy } from "@/lib/csp";
import { readPublicEnvironment } from "@/lib/environment";
import { getSupabaseCookieOptions } from "@/lib/supabase/cookie-options";
import { safeNextPath } from "@/lib/safe-next-path";

// Quem já tem sessão válida não precisa ver a landing nem o login.
const ENTRY_PATHS = new Set(["/", "/entrar", "/cadastrar"]);
// Rotas que leem ou renovam a sessão; as demais só recebem a CSP.
const SESSION_PATHS = /^\/(?:entrar|cadastrar|atualizar-senha)?$|^\/(?:obras|api\/obras|api\/conta|conta|convite|avisos|nova-despesa)(?:\/|$)/;

export async function proxy(request: NextRequest) {
  const environment = readPublicEnvironment({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy({
    nonce,
    supabaseUrl: environment.NEXT_PUBLIC_SUPABASE_URL,
    dev: process.env.NODE_ENV === "development",
  });
  // Produção aplica a CSP; desenvolvimento só relata. O Next tira o nonce do cabeçalho da requisição.
  const cspHeader = process.env.NODE_ENV === "production" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
  // Lê request.headers na hora: os cookies renovados pelo Supabase entram nele.
  const next = () => {
    const headers = new Headers(request.headers);
    headers.set("x-nonce", nonce);
    headers.set(cspHeader, csp);
    const response = NextResponse.next({ request: { headers } });
    response.headers.set(cspHeader, csp);
    return response;
  };
  let response = next();
  if (!SESSION_PATHS.test(request.nextUrl.pathname)) return response;
  const supabase = createServerClient(
    environment.NEXT_PUBLIC_SUPABASE_URL,
    environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookieOptions: getSupabaseCookieOptions(),
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = next();
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
          for (const [name, value] of Object.entries(headers)) {
            response.headers.set(name, value);
          }
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  if (data?.claims && ENTRY_PATHS.has(request.nextUrl.pathname)) {
    const destination = safeNextPath(request.nextUrl.searchParams.get("next"), request.nextUrl.origin);
    const redirect = NextResponse.redirect(new URL(destination, request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }
  // Convite aberto sem sessão: login e volta ao convite (o login valida o "next").
  if (!data?.claims && request.nextUrl.pathname.startsWith("/convite/")) {
    const login = new URL("/entrar", request.url);
    login.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = {
  // Toda página, para a CSP; fora ficam os arquivos estáticos e as rotas de API sem sessão.
  matcher: ["/((?!api/|_next/static|_next/image|icons/|favicon.ico|robots.txt).*)", "/api/obras/:path*", "/api/conta/:path*"],
};
