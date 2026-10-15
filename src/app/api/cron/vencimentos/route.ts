import { timingSafeEqual } from "node:crypto";
import { createAnonClient } from "@/lib/supabase/anon";
import { logActionError } from "@/lib/log";
import { createWebPushSender } from "@/modules/notifications/push-sender";
import { runDueAlerts } from "@/modules/notifications/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "Cache-Control": "no-store" };
const bearer = (header: string | null) => (header?.startsWith("Bearer ") ? header.slice(7) : "");

function matches(given: string, expected: string) {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET ?? "";
  const publicKey = process.env.VAPID_PUBLIC_KEY ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY ?? "";
  const subject = process.env.VAPID_SUBJECT ?? "";
  // 16 é o mínimo que assert_job_secret aceita: menos que isso falharia só depois, com 500.
  if (secret.length < 16 || !publicKey || !privateKey || !subject) return Response.json({ error: "not configured" }, { status: 503, headers: noStore });
  const given = bearer(request.headers.get("authorization"));
  if (!matches(given, secret)) return Response.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  try {
    const stats = await runDueAlerts(createAnonClient(), secret, createWebPushSender({ publicKey, privateKey, subject }));
    return Response.json(stats, { headers: noStore });
  } catch (error) {
    logActionError("cron/vencimentos", error);
    return Response.json({ error: "failed" }, { status: 500, headers: noStore });
  }
}
