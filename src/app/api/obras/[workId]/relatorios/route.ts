import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { fetchFinancialActivity } from "@/modules/finance/activity";
import { fetchFinancialSummary } from "@/modules/dashboard/summary";
import { fetchFinancialCostDimensions } from "@/modules/reports/cost-dimensions";
import { parseReportFilters } from "@/modules/reports/filters";
import { collectReportEvents, REPORT_EVENT_LIMIT } from "@/modules/reports/pagination";
import { createPdfReport } from "@/modules/reports/pdf";
import { createXlsxReport } from "@/modules/reports/xlsx";
import { createCsvReport } from "@/modules/reports/csv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function fileSlug(name: string) {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "obra";
}

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request, context: { params: Promise<{ workId: string }> }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return errorResponse("Autenticação necessária.", 401);

  const { workId } = await context.params;
  const { searchParams } = new URL(request.url);
  const formats = searchParams.getAll("formato");
  const format = formats[0];
  if (formats.length !== 1 || (format !== "pdf" && format !== "xlsx" && format !== "csv")) return errorResponse("Formato deve ser pdf, xlsx ou csv.", 400);
  const parsedFilters = parseReportFilters(searchParams);
  if (!parsedFilters.success) return errorResponse("Filtros de relatório inválidos.", 400);

  const { data: work, error: workError } = await supabase.from("works").select("id,name").eq("id", workId).maybeSingle();
  if (workError || !work) return errorResponse("Obra não encontrada.", 404);

  try {
    const [summary, costDimensions, eventResult] = await Promise.all([
      fetchFinancialSummary(supabase, work.id),
      fetchFinancialCostDimensions(supabase, work.id, parsedFilters.data),
      collectReportEvents((offset) => fetchFinancialActivity(supabase, work.id, {
        ...parsedFilters.data,
        limit: 100,
        offset,
      })),
    ]);
    const document = {
      work,
      generatedAt: new Date().toISOString(),
      filters: parsedFilters.data,
      summary,
      costDimensions,
      events: eventResult.events,
      eventsTruncated: eventResult.truncated,
    };
    const bytes = format === "pdf" ? await createPdfReport(document)
      : format === "xlsx" ? await createXlsxReport(document)
      : new TextEncoder().encode(createCsvReport(document));
    const contentType = format === "pdf" ? "application/pdf"
      : format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      : "text/csv; charset=utf-8";
    const filename = "relatorio-" + fileSlug(work.name) + "-" + work.id + "." + format;
    const body = new Uint8Array(bytes.byteLength);
    body.set(bytes);
    return new Response(body.buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "private, no-store",
        "X-Relatorio-Limite-Eventos": String(REPORT_EVENT_LIMIT),
      },
    });
  } catch {
    return errorResponse("Não foi possível gerar o relatório agora.", 500);
  }
}
