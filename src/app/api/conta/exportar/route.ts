import { todayISO } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { exportMyData } from "@/modules/account/service";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const json = (error: string, status: number) => Response.json({ error }, { status, headers: NO_STORE });

export async function GET(): Promise<Response> {
  const db = await createSupabaseServerClient();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return json("Entre na sua conta para baixar seus dados.", 401);

  // the server client already logs the failed RPC
  const { data, error } = await exportMyData(db);
  if (error) return json("Não foi possível gerar o arquivo. Tente de novo.", 500);

  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="construlink-dados-${todayISO()}.json"`,
    },
  });
}
