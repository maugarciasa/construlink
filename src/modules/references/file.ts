import { inflateRawSync } from "node:zlib";
import { Workbook, type Worksheet } from "exceljs";
import {
  MAX_REFERENCE_CSV_BYTES,
  MAX_REFERENCE_ROWS,
  matchReferenceCsvHeaders,
  parseReferenceCsv,
  type ReferenceCsvItem,
  type ReferenceRowIssue,
} from "./csv";

export const MAX_REFERENCE_XLSX_BYTES = 15 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 512;
const MAX_ZIP_UNCOMPRESSED_BYTES = 60 * 1024 * 1024;
const MAX_ZIP_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_WORKSHEET_COUNT = 100;
const MAX_WORKSHEET_ROWS = MAX_REFERENCE_ROWS + 100;
const MAX_WORKSHEET_COLUMNS = 128;
const MAX_WORKBOOK_CELLS = 500_000;

export type ReferenceFilePreview = {
  items: ReferenceCsvItem[];
  errors: ReferenceRowIssue[];
  worksheetNames?: string[];
  selectedWorksheet?: string;
};

type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
};

function issue(code: ReferenceRowIssue["code"], message: string): ReferenceFilePreview {
  return { items: [], errors: [{ row: 1, code, message }] };
}

function zipDirectory(bytes: Uint8Array): { entries: ZipEntry[]; error?: string } {
  const minimum = Math.max(0, bytes.byteLength - 65_557);
  let endOffset = -1;
  for (let offset = bytes.byteLength - 22; offset >= minimum; offset -= 1) {
    if (bytes[offset] === 0x50 && bytes[offset + 1] === 0x4b && bytes[offset + 2] === 0x05 && bytes[offset + 3] === 0x06) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) return { entries: [], error: "Pacote XLSX inválido ou incompleto." };

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const disk = view.getUint16(endOffset + 4, true);
  const centralDisk = view.getUint16(endOffset + 6, true);
  const diskEntries = view.getUint16(endOffset + 8, true);
  const totalEntries = view.getUint16(endOffset + 10, true);
  const centralSize = view.getUint32(endOffset + 12, true);
  const centralOffset = view.getUint32(endOffset + 16, true);
  const commentLength = view.getUint16(endOffset + 20, true);
  if (disk !== 0 || centralDisk !== 0 || diskEntries !== totalEntries
    || diskEntries === 0xffff || centralOffset === 0xffffffff || centralSize === 0xffffffff
    || endOffset + 22 + commentLength !== bytes.byteLength
    || totalEntries < 1 || totalEntries > MAX_ZIP_ENTRIES
    || centralOffset + centralSize > endOffset) {
    return { entries: [], error: "O XLSX usa estrutura ZIP inválida ou acima dos limites permitidos." };
  }

  const decoder = new TextDecoder("utf-8", { fatal: true });
  const entries: ZipEntry[] = [];
  const names = new Set<string>();
  let cursor = centralOffset;
  let uncompressedTotal = 0;
  try {
    for (let index = 0; index < totalEntries; index += 1) {
      if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== 0x02014b50) {
        return { entries: [], error: "Índice ZIP do XLSX inválido." };
      }
      const flags = view.getUint16(cursor + 8, true);
      const method = view.getUint16(cursor + 10, true);
      const compressedSize = view.getUint32(cursor + 20, true);
      const uncompressedSize = view.getUint32(cursor + 24, true);
      const fileNameLength = view.getUint16(cursor + 28, true);
      const extraLength = view.getUint16(cursor + 30, true);
      const entryCommentLength = view.getUint16(cursor + 32, true);
      const diskStart = view.getUint16(cursor + 34, true);
      const localHeaderOffset = view.getUint32(cursor + 42, true);
      const end = cursor + 46 + fileNameLength + extraLength + entryCommentLength;
      if (end > bytes.byteLength || diskStart !== 0 || (flags & 1) !== 0
        || ![0, 8].includes(method) || compressedSize === 0xffffffff
        || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff
        || uncompressedSize > MAX_ZIP_ENTRY_BYTES) {
        return { entries: [], error: "O XLSX contém uma entrada ZIP não suportada ou acima do limite." };
      }
      const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + fileNameLength));
      if (name.startsWith("/") || name.includes("\\") || name.split("/").includes("..") || names.has(name)) {
        return { entries: [], error: "O XLSX contém caminho ou nome ZIP inválido." };
      }
      names.add(name);
      uncompressedTotal += uncompressedSize;
      if (uncompressedTotal > MAX_ZIP_UNCOMPRESSED_BYTES) {
        return { entries: [], error: "O conteúdo descompactado do XLSX excede 60 MiB." };
      }
      entries.push({ name, method, compressedSize, uncompressedSize, localHeaderOffset });
      cursor = end;
    }
  } catch {
    return { entries: [], error: "O XLSX contém nomes ZIP inválidos." };
  }
  if (cursor !== centralOffset + centralSize) return { entries: [], error: "Índice ZIP do XLSX inconsistente." };
  return { entries };
}

function entryBytes(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localHeaderOffset;
  if (offset + 30 > bytes.byteLength || view.getUint32(offset, true) !== 0x04034b50) {
    throw new Error("Cabeçalho local ZIP inválido.");
  }
  const fileNameLength = view.getUint16(offset + 26, true);
  const extraLength = view.getUint16(offset + 28, true);
  const start = offset + 30 + fileNameLength + extraLength;
  const end = start + entry.compressedSize;
  if (end > bytes.byteLength) throw new Error("Conteúdo ZIP truncado.");
  const compressed = bytes.subarray(start, end);
  const expanded = entry.method === 0
    ? compressed
    : inflateRawSync(compressed, { maxOutputLength: entry.uncompressedSize });
  if (expanded.byteLength !== entry.uncompressedSize) throw new Error("Tamanho ZIP inconsistente.");
  return expanded;
}

function validatePackageRelationships(bytes: Uint8Array, entries: ZipEntry[]): string | null {
  if (entries.some(({ name }) => /^xl\/externalLinks\//i.test(name) || /vbaProject[.]bin$/i.test(name))) {
    return "O arquivo contém referência externa ou macro e foi rejeitado.";
  }
  try {
    for (const entry of entries.filter(({ name }) => name.endsWith(".rels"))) {
      const xml = new TextDecoder("utf-8", { fatal: true }).decode(entryBytes(bytes, entry));
      if (/TargetMode\s*=\s*["']External["']/i.test(xml) || /<externalReference\b/i.test(xml)) {
        return "O arquivo contém links ou referências externas.";
      }
    }
  } catch {
    return "As relações internas do XLSX não puderam ser verificadas.";
  }
  return null;
}

function csvCell(value: string): string {
  if (/[;"\r\n]/.test(value)) return '"' + value.replaceAll('"', '""') + '"';
  return value;
}

function excelPriceText(value: unknown): string {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    const plain = value.toString();
    if (!/^-?(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(plain)) return "";
    return plain.replace(".", ",");
  }
  return typeof value === "string" ? value : "";
}

function plainCellText(value: unknown): string | null {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value instanceof Date) return null;
  return null;
}

function findHeader(worksheet: Worksheet): { row: number; columns: Map<string, number> } | null {
  const rowsToScan = Math.min(worksheet.rowCount, 40);
  for (let rowNumber = 1; rowNumber <= rowsToScan; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    if (row.hidden) continue;
    const width = Math.min(row.cellCount, MAX_WORKSHEET_COLUMNS);
    const values = Array.from({ length: width }, (_, index) => {
      const value = row.getCell(index + 1).value;
      return typeof value === "string" ? value : "";
    });
    const columns = matchReferenceCsvHeaders(values);
    if (columns) return { row: rowNumber, columns: new Map([...columns].map(([field, column]) => [field, column + 1])) };
  }
  return null;
}

async function parseXlsx(bytes: Uint8Array, selectedWorksheet?: string): Promise<ReferenceFilePreview> {
  if (bytes.byteLength > MAX_REFERENCE_XLSX_BYTES) {
    return issue("file_too_large", "O XLSX excede o limite de 15 MiB.");
  }
  if (bytes.byteLength < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return issue("invalid_xlsx", "O arquivo não tem assinatura XLSX válida.");
  }
  const directory = zipDirectory(bytes);
  if (directory.error) return issue("unsafe_workbook", directory.error);
  const relationshipError = validatePackageRelationships(bytes, directory.entries);
  if (relationshipError) return issue("external_link", relationshipError);

  try {
    const workbook = new Workbook();
    const workbookData = Buffer.from(bytes) as unknown as Parameters<typeof workbook.xlsx.load>[0];
    await workbook.xlsx.load(workbookData);
    if (workbook.worksheets.length > MAX_WORKSHEET_COUNT) {
      return issue("unsafe_workbook", "O XLSX tem mais de 100 planilhas.");
    }

    let cellCount = 0;
    for (const sheet of workbook.worksheets) {
      if (sheet.rowCount > MAX_WORKSHEET_ROWS || sheet.columnCount > MAX_WORKSHEET_COLUMNS) {
        return issue("unsafe_workbook", "Uma planilha excede os limites de linhas ou colunas.");
      }
      let unsafeCode: "formula_cell" | "external_link" | "unsafe_workbook" | null = null;
      sheet.eachRow({ includeEmpty: false }, (row) => {
        row.eachCell({ includeEmpty: false }, (cell) => {
          cellCount += 1;
          const value = cell.value;
          if (value && typeof value === "object" && !(value instanceof Date)) {
            const record = value as unknown as Record<string, unknown>;
            if ("formula" in record || "sharedFormula" in record || "result" in record) unsafeCode = "formula_cell";
            else if ("hyperlink" in record) unsafeCode = "external_link";
            else unsafeCode = "unsafe_workbook";
          }
        });
      });
      if (unsafeCode) {
        const code = unsafeCode;
        const message = code === "formula_cell" ? "Fórmulas não são aceitas; informe valores já calculados."
          : code === "external_link" ? "Células com links não são aceitas."
            : "A planilha contém tipos de célula não suportados.";
        return issue(code, message);
      }
      if (cellCount > MAX_WORKBOOK_CELLS) return issue("unsafe_workbook", "O XLSX tem mais de 500.000 células preenchidas.");
    }

    const candidates = workbook.worksheets
      .filter((sheet) => sheet.state === "visible" && findHeader(sheet) !== null)
      .map((sheet) => sheet.name);
    if (selectedWorksheet === undefined && candidates.length > 1) {
      return {
        items: [],
        errors: [{ row: 1, code: "ambiguous_worksheet", message: "Selecione a planilha que contém os preços desejados." }],
        worksheetNames: candidates,
      };
    }
    const selectedName = selectedWorksheet ?? candidates[0];
    if (!selectedName || !candidates.includes(selectedName)) {
      return {
        items: [],
        errors: [{ row: 1, code: "missing_worksheet", message: "Não encontrei uma planilha visível com os quatro cabeçalhos exigidos." }],
        worksheetNames: candidates,
      };
    }

    const sheet = workbook.getWorksheet(selectedName);
    if (!sheet) return issue("missing_worksheet", "A planilha selecionada não existe.");
    const header = findHeader(sheet);
    if (!header) return issue("missing_worksheet", "A planilha selecionada não contém cabeçalho reconhecido.");
    const rows: string[] = [];
    for (let rowNumber = header.row; rowNumber <= sheet.rowCount; rowNumber += 1) {
      const row = sheet.getRow(rowNumber);
      if (rowNumber > header.row && row.hidden) continue;
      const cells = Array.from({ length: Math.min(row.cellCount, MAX_WORKSHEET_COLUMNS) }, (_, index) => {
        const value = row.getCell(index + 1).value;
        if (rowNumber === header.row) return typeof value === "string" ? value : "";
        const field = [...header.columns].find(([, column]) => column === index + 1)?.[0];
        if (field === "price") return excelPriceText(value);
        return plainCellText(value) ?? "";
      });
      rows.push(cells.map(csvCell).join(";"));
    }
    const parsed = parseReferenceCsv(rows.join("\n"));
    return { ...parsed, selectedWorksheet: selectedName, worksheetNames: candidates };
  } catch {
    return issue("invalid_xlsx", "O XLSX está corrompido ou usa um formato não suportado.");
  }
}

/** Parses only user-provided CSV or XLSX bytes; it never downloads SINAPI or CUB data. */
export async function parseReferenceFile(
  filename: string,
  bytes: Uint8Array,
  selectedWorksheet?: string,
): Promise<ReferenceFilePreview> {
  if (/\.csv$/i.test(filename)) {
    if (bytes.byteLength > MAX_REFERENCE_CSV_BYTES) {
      return issue("file_too_large", "O CSV excede o limite de 4 MiB.");
    }
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      return parseReferenceCsv(text);
    } catch {
      return issue("invalid_csv", "O arquivo não está codificado em UTF-8 válido.");
    }
  }
  if (/\.xlsx$/i.test(filename)) return parseXlsx(bytes, selectedWorksheet);
  return issue("unsupported_file", "Envie um arquivo CSV ou XLSX.");
}
