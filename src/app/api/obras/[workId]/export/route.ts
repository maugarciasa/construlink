import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getDocumentUrl } from "@/modules/documents/workflows";
import { exportableAttachments, publicExportPayload } from "@/modules/exports/attachments";
import { rowsToCsv } from "@/modules/exports/format";
import { workExportPayloadSchema } from "@/modules/exports/schema";
import { createRateLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const exportRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 5,
});

type ExportRpcClient = {
  rpc(name: "work_export_payload", args: { p_work_id: string }): Promise<{
    data: unknown;
    error: { code?: string } | null;
  }>;
};

class ExportFailure extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function GET(_request: Request, context: { params: Promise<{ workId: string }> }): Promise<Response> {
  const params = await context.params;
  const workId = z.uuid().safeParse(params.workId);
  if (!workId.success) return jsonError(400, "Identificador da obra inválido.");

  const supabase = await createSupabaseServerClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return jsonError(401, "Entre novamente para exportar seus dados.");

  const limit = exportRateLimiter.check(auth.user.id);
  if (!limit.success) {
    return new Response(
      JSON.stringify({ error: "Muitas solicitações. Aguarde um momento antes de gerar outra exportação." }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Retry-After": String(Math.ceil(limit.resetMs / 1000)),
        },
      },
    );
  }

  const { data, error } = await (supabase as unknown as ExportRpcClient).rpc("work_export_payload", {
    p_work_id: workId.data,
  });
  if (error) {
    return error.code === "42501"
      ? jsonError(404, "Obra não encontrada.")
      : jsonError(503, "Não foi possível preparar o arquivo de exportação.");
  }

  const parsed = workExportPayloadSchema.safeParse(data);
  if (!parsed.success || parsed.data.workId !== workId.data) {
    return jsonError(503, "O conteúdo da exportação não passou pela validação.");
  }

  let tempPath: string | undefined;
  try {
    tempPath = await mkdtemp(join(tmpdir(), "construlink-export-"));
    const contentPath = join(tempPath, "conteudo");
    const attachmentPath = join(contentPath, "attachments");
    const tablePath = join(contentPath, "tables");
    await Promise.all([mkdir(attachmentPath, { recursive: true }), mkdir(tablePath, { recursive: true })]);

    const attachments = exportableAttachments(parsed.data);
    const downloadManifest = [];
    for (const attachment of attachments) {
      const signedUrl = await getDocumentUrl(supabase, workId.data, attachment.id);
      const response = await fetch(signedUrl, { cache: "no-store", signal: AbortSignal.timeout(30_000) });
      if (!response.ok) throw new ExportFailure(502, "Um anexo privado não pôde ser incluído. Nenhum ZIP parcial foi entregue.");
      const bytes = Buffer.from(await response.arrayBuffer());
      const checksum = createHash("sha256").update(bytes).digest("hex");
      if (bytes.byteLength !== attachment.sizeBytes || checksum !== attachment.sha256) {
        throw new ExportFailure(502, "Um anexo não corresponde ao tamanho ou hash registrado. Nenhum ZIP parcial foi entregue.");
      }
      const outputPath = join(attachmentPath, `${attachment.id}_${attachment.filename}`);
      await writeFile(outputPath, bytes, { flag: "wx" });
      downloadManifest.push({
        id: attachment.id,
        archivePath: `attachments/${attachment.id}_${attachment.filename}`,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
        sha256: checksum,
      });
    }

    const portable = publicExportPayload(parsed.data);
    const tableCounts = Object.fromEntries(Object.entries(portable.tables).map(([name, table]) => [name, table.rows.length]));
    await writeFile(join(contentPath, "data.json"), `${JSON.stringify(portable, null, 2)}\n`, "utf8");
    for (const [name, table] of Object.entries(portable.tables)) {
      await writeFile(
        join(tablePath, `${name}.csv`),
        rowsToCsv(table.columns, table.rows, new Set(table.numericColumns)),
        "utf8",
      );
    }
    await writeFile(join(contentPath, "manifest.json"), `${JSON.stringify({
      schemaVersion: 1,
      workId: portable.workId,
      snapshotAt: portable.exportedAt,
      tableRows: tableCounts,
      csv: { encoding: "UTF-8 with BOM", delimiter: ";", lineEndings: "CRLF", decimalValues: "exact strings" },
      attachments: downloadManifest,
      excludedUnreadyAttachmentCount: (parsed.data.tables.documents?.rows ?? []).filter((row) => row.status !== "ready").length,
    }, null, 2)}\n`, "utf8");

    const archivePath = join(tempPath, "export.zip");
    const { default: archiver } = await import("archiver");
    const archive = archiver("zip", { zlib: { level: 6 } });
    const output = createWriteStream(archivePath, { flags: "wx" });
    const finalized = new Promise<void>((resolve, reject) => {
      output.once("close", resolve);
      output.once("error", reject);
      archive.once("error", reject);
    });
    archive.pipe(output);
    archive.directory(contentPath, false);
    await archive.finalize();
    await finalized;
    const archiveStats = await stat(archivePath);
    const fileStream = createReadStream(archivePath);
    const cleanup = () => { if (tempPath) void rm(tempPath, { recursive: true, force: true }); };
    fileStream.once("close", cleanup);
    fileStream.once("error", cleanup);
    return new Response(Readable.toWeb(fileStream) as ReadableStream<Uint8Array>, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Length": String(archiveStats.size),
        "Content-Disposition": `attachment; filename="construlink-${workId.data}.zip"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (tempPath) await rm(tempPath, { recursive: true, force: true });
    return error instanceof ExportFailure
      ? jsonError(error.status, error.message)
      : jsonError(503, "A exportação falhou. Verifique a conexão e tente novamente.");
  }
}

function jsonError(status: number, message: string): Response {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}
