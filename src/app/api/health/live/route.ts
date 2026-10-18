import { VERSAO } from "@/lib/versao";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(): Response {
  return Response.json(
    { status: "live" },
    { headers: { "Cache-Control": "no-store", "x-versao": VERSAO } },
  );
}
