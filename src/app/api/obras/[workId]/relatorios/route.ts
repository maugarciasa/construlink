import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parseReportFilters } from "@/modules/reports/filters";
import { fetchFinancialReportSnapshot } from "@/modules/reports/snapshot";
import { REPORT_EVENT_LIMIT } from "@/modules/reports/pagination";
import { createPdfReport } from "@/modules/reports/pdf";
import { createXlsxReport } from "@/modules/reports/xlsx";
import { createCsvReport } from "@/modules/reports/csv";

import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reportRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 15,
});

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

  const limit = reportRateLimiter.check(user.id);
  if (!limit.success) {
    return NextResponse.json(
      { error: "Muitas solicitações. Aguarde um momento antes de gerar outro relatório." },
      {
        status: 429,
        headers: {
          "Cache-Control": "private, no-store",
          "Retry-After": String(Math.ceil(limit.resetMs / 1000)),
        },
      },
    );
  }

  const { workId } = await context.params;
  if (!z.uuid().safeParse(workId).success) return errorResponse("Obra não encontrada.", 404);
  const { searchParams } = new URL(request.url);
  const formats = searchParams.getAll("formato");
  const format = formats[0];
  if (formats.length !== 1 || (format !== "pdf" && format !== "xlsx" && format !== "csv")) return errorResponse("Formato deve ser pdf, xlsx ou csv.", 400);
  const parsedFilters = parseReportFilters(searchParams);
  if (!parsedFilters.success) return errorResponse("Filtros de relatório inválidos.", 400);

  try {
    const document = await fetchFinancialReportSnapshot(supabase, workId, parsedFilters.data);
    const bytes = format === "pdf" ? await createPdfReport(document)
      : format === "xlsx" ? await createXlsxReport(document)
      : new TextEncoder().encode(createCsvReport(document));
    const contentType = format === "pdf" ? "application/pdf"
      : format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      : "text/csv; charset=utf-8";
    const filename = "relatorio-" + fileSlug(document.work.name) + "-" + document.work.id + "." + format;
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
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code === "42501") return errorResponse("Obra não encontrada.", 404);
    if (code === "22023") return errorResponse("Filtros de relatório inválidos.", 400);
    return errorResponse("Não foi possível gerar o relatório agora.", 500);
  }
}
