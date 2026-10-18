import { VERSAO } from "@/lib/versao";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(): Response {
  const configuredRelease = process.env.APP_RELEASE_SHA ?? "";
  const release = /^[a-f0-9]{7,64}$/i.test(configuredRelease)
    ? configuredRelease
    : "unknown";

  return Response.json(
    { release },
    { headers: { "Cache-Control": "no-store", "x-versao": VERSAO } },
  );
}
