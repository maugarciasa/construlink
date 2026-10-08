import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { readPublicEnvironment } from "@/lib/environment";
import { getSupabaseCookieOptions } from "@/lib/supabase/cookie-options";
import { safeNextPath } from "@/lib/safe-next-path";

// Quem já tem sessão válida não precisa ver a landing nem o login.
const ENTRY_PATHS = new Set(["/", "/entrar", "/cadastrar"]);

export async function proxy(request: NextRequest) {
  const environment = readPublicEnvironment({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  let response = NextResponse.next({ request });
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
          response = NextResponse.next({ request });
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
  matcher: ["/", "/entrar", "/cadastrar", "/obras/:path*", "/api/obras/:path*", "/configuracoes/:path*", "/atualizar-senha", "/convite/:path*"],
};
