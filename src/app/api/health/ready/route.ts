import { isIP } from "node:net";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const probeTimeoutMs = 2_000;

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "host.docker.internal") return true;
  const addressType = isIP(host);
  if (addressType === 4) return Number(host.split(".")[0]) === 127;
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

  const probeUrl = new URL("/rest/v1/", config.url);
  try {
    const response = await fetch(probeUrl, {
      headers: {
        Accept: "application/openapi+json",
        apikey: config.key,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(probeTimeoutMs),
    });
    return response.ok ? ready() : notReady();
  } catch {
    return notReady();
  }
}

function ready(): Response {
  return Response.json(
    { status: "ready" },
    { headers: { "Cache-Control": "no-store" } },
  );
}

function notReady(): Response {
  return Response.json(
    { status: "not_ready" },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
