import { z } from "zod";
import { todayISO } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buildReport, reportFileName, TOO_MANY_ROWS_ERROR } from "@/modules/reports/build-report";
import { parseReportQuery } from "@/modules/reports/params";
import { buildPdf } from "@/modules/reports/pdf";
import { loadReportData } from "@/modules/reports/service";
import { buildWorkbook } from "@/modules/reports/xlsx";
import { canSeeMoney, getWorkAccess } from "@/modules/sharing/access";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };
const json = (error: string, status: number) => Response.json({ error }, { status, headers: NO_STORE });

const CONTENT_TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
} as const;

export async function GET(request: Request, { params }: { params: Promise<{ workId: string }> }): Promise<Response> {
  const db = await createSupabaseServerClient();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return json("Entre na sua conta para baixar o relatório.", 401);

  const { workId } = await params;
  if (!z.uuid().safeParse(workId).success) return json("Obra não encontrada.", 404);
  // lançador vê só as próprias despesas e não tem relatórios: mesmo 404 de obra inexistente
  const access = await getWorkAccess(db, auth.user.id, workId);
  if (!access || !canSeeMoney(access.role)) return json("Obra não encontrada.", 404);
  const query = parseReportQuery(new URL(request.url).searchParams);
  if (!query.ok) return json(query.error, 400);
  const { format, ...filters } = query.data;

  const loaded = await loadReportData(db, workId, filters);
  if (!loaded.ok) {
    if ("notFound" in loaded) return json(loaded.error, 404);
    return json(loaded.error, loaded.error === TOO_MANY_ROWS_ERROR ? 422 : 500);
  }

  const today = todayISO();
  const report = buildReport({ ...loaded.data, filters, today });
  const body = format === "xlsx" ? await buildWorkbook(report) : await buildPdf(report, today);
  return new Response(Buffer.from(body), {
    headers: {
      ...NO_STORE,
      "Content-Type": CONTENT_TYPES[format],
      "Content-Disposition": `attachment; filename="${reportFileName(report.workName, format, filters)}"`,
    },
  });
}
