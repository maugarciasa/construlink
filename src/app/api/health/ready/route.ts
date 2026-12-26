import { isIP } from "node:net";
import { VERSAO } from "@/lib/versao";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const probeTimeoutMs = 2_000;

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "host.docker.internal" ||
    !host.includes(".") ||
    host.endsWith(".internal") ||
    host.endsWith(".local") ||
    host.endsWith(".cluster.local")
  ) {
    return true;
  }
  const addressType = isIP(host);
  if (addressType === 4) {
    const [a, b] = host.split(".").map(Number);
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return addressType === 6 && host === "::1";
}

function getSupabaseConfig(): { url: URL; key: string } | null {
  const rawUrl =
    process.env.CONSTRULINK_SUPABASE_INTERNAL_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!rawUrl || !key) return null;

  try {
    const url = new URL(rawUrl);
    if (
      (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalHost(url.hostname))) ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return { url, key };
  } catch {
    return null;
  }
}

export async function GET(): Promise<Response> {
  const config = getSupabaseConfig();
  if (!config) return notReady();

  try {
    const response = await fetch(new URL("/rest/v1/works?select=id&limit=1", config.url), {
      headers: { apikey: config.key },
      cache: "no-store",
      signal: AbortSignal.timeout(probeTimeoutMs),
    });
    if (response.ok) return ready();
    // anon não lê `works`: a recusa 42501 vem do próprio Postgres e prova que ele respondeu, sem expor dado.
    const body: unknown = await response.json();
    return (body as { code?: unknown } | null)?.code === "42501" ? ready() : notReady();
  } catch {
    return notReady();
  }
}

function ready(): Response {
  return Response.json(
    { status: "ready" },
    { headers: { "Cache-Control": "no-store", "x-versao": VERSAO } },
  );
}

function notReady(): Response {
  return Response.json(
    { status: "not_ready" },
    { status: 503, headers: { "Cache-Control": "no-store", "x-versao": VERSAO } },
  );
}
