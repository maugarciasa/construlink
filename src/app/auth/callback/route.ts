import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { readPublicEnvironment } from "@/lib/environment";

function safeNextPath(value: string | null, origin: string): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/obras";
  try {
    const url = new URL(value, origin);
    return url.origin === origin ? `${url.pathname}${url.search}${url.hash}` : "/obras";
  } catch {
    return "/obras";
  }
}

// Atrás do proxy o servidor escuta em 0.0.0.0, então request.url não traz a origem pública.
function publicOrigin(requestUrl: URL): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!configured) return requestUrl.origin;
  try {
    return new URL(configured).origin;
  } catch {
    return requestUrl.origin;
  }
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const origin = publicOrigin(url);
  const code = url.searchParams.get("code");
  const destination = safeNextPath(url.searchParams.get("next"), origin);
  if (code) {
    const environment = readPublicEnvironment({
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    });
    let supabaseResponse = new NextResponse(null);
    const supabase = createServerClient(
      environment.NEXT_PUBLIC_SUPABASE_URL,
      environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(cookiesToSet, headers) {
            for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
            supabaseResponse = new NextResponse(null);
            for (const { name, value, options } of cookiesToSet) {
              supabaseResponse.cookies.set(name, value, options);
            }
            for (const [name, value] of Object.entries(headers)) {
              supabaseResponse.headers.set(name, value);
            }
          },
        },
      },
    );
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(new URL("/entrar?recuperacao=expirada", origin));
    }
    const redirect = NextResponse.redirect(new URL(destination, origin));
    for (const cookie of supabaseResponse.cookies.getAll()) redirect.cookies.set(cookie);
    for (const [name, value] of supabaseResponse.headers) redirect.headers.set(name, value);
    return redirect;
  }
  return NextResponse.redirect(new URL(destination, origin));
}
