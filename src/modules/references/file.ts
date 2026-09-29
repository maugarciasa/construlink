import { inflateRawSync } from "node:zlib";
import { SaxesParser } from "saxes";
import {
  MAX_REFERENCE_CSV_BYTES,
  MAX_REFERENCE_ROWS,
  matchReferenceCsvHeaders,
  parseReferenceCsv,
  type ReferenceCsvField,
  type ReferenceCsvItem,
  type ReferenceRowIssue,
} from "./csv";

export const MAX_REFERENCE_XLSX_BYTES = 15 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 512;
const MAX_ZIP_UNCOMPRESSED_BYTES = 160 * 1024 * 1024;
const MAX_ZIP_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_WORKSHEET_COUNT = 100;
const MAX_WORKSHEET_ROWS = 70_000;
const MAX_WORKSHEET_COLUMNS = 128;
const MAX_SELECTED_WORKSHEET_CELLS = 750_000;
const XML_CHUNK_BYTES = 64 * 1024;

export type ReferenceFilePreview = {
  items: ReferenceCsvItem[];
  errors: ReferenceRowIssue[];
  worksheetNames?: string[];
  selectedWorksheet?: string;
  unpricedRowCount?: number;
};

type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
};

type WorkbookSheet = {
  name: string;
  id: number;
  state: string;
  rId: string;
};

type WorksheetSource = {
  sheet: WorkbookSheet;
  entry: ZipEntry;
};

type ParsedCell = {
  value: unknown;
  hasFormula: boolean;
  formulaText: string;
};

type ParsedWorksheetRow = {
  number: number;
  hidden: boolean;
  cells: Map<number, ParsedCell>;
};

type WorksheetHeader = {
  row: number;
  columns: Map<ReferenceCsvField, number>;
  regionalPrice: boolean;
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
        return { entries: [], error: "O conteúdo descompactado do XLSX excede 160 MiB." };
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

function xmlAttributes(source: string): Map<string, string> {
  const attributes = new Map<string, string>();
  const pattern = /([A-Za-z_:][A-Za-z0-9_.:-]*)\s*=\s*(["'])(.*?)\2/g;
  for (const match of source.matchAll(pattern)) {
    attributes.set(match[1]!, decodeXmlAttribute(match[3]!));
  }
  return attributes;
}

function decodeXmlAttribute(value: string): string {
  return value.replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(parseInt(code, 10)))
    .replaceAll("&quot;", '"').replaceAll("&apos;", "'").replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}

function validatePackageRelationships(bytes: Uint8Array, entries: ZipEntry[]): string | null {
  if (entries.some(({ name }) => /^xl\/externalLinks\//i.test(name) || /vbaProject[.]bin$/i.test(name))) {
    return "O arquivo contém referência externa ou macro e foi rejeitado.";
  }
  try {
    for (const entry of entries.filter(({ name }) => name.endsWith(".rels"))) {
      const xml = new TextDecoder("utf-8", { fatal: true }).decode(entryBytes(bytes, entry));
      if (/<externalReference\b/i.test(xml)) return "O arquivo contém referências externas.";
      const relationships = xml.match(/<Relationship\b[^>]*\/?\s*>/gi) ?? [];
      for (const relationship of relationships) {
        const attributes = xmlAttributes(relationship);
        if (attributes.get("TargetMode")?.toLowerCase() !== "external") continue;
        const type = attributes.get("Type") ?? "";
        const target = attributes.get("Target") ?? "";
        const publishedCaixaTechnicalSheet = type.endsWith("/hyperlink")
          && /^https:\/\/www\.caixa\.gov\.br\/Downloads\/sinapi-[^\s"'<>]+$/i.test(target);
        if (!publishedCaixaTechnicalSheet) return "O arquivo contém links ou referências externas não permitidos.";
      }
    }
  } catch {
    return "As relações internas do XLSX não puderam ser verificadas.";
  }
  return null;
}

function workbookSheetMetadata(bytes: Uint8Array, entries: ZipEntry[]): WorkbookSheet[] | null {
  const workbookEntry = entries.find(({ name }) => name === "xl/workbook.xml");
  if (!workbookEntry) return null;
  const xml = new TextDecoder("utf-8", { fatal: true }).decode(entryBytes(bytes, workbookEntry));
  const sheets: WorkbookSheet[] = [];
  for (const [, attributesText] of xml.matchAll(/<sheet\b([^>]*)\/?\s*>/gi)) {
    const attributes = xmlAttributes(attributesText ?? "");
    const name = attributes.get("name");
    const id = Number(attributes.get("sheetId"));
    const rId = attributes.get("r:id");
    if (!name || !Number.isSafeInteger(id) || id < 1 || !rId) return null;
    sheets.push({ name, id, state: attributes.get("state") ?? "visible", rId });
  }
  return sheets.length > 0 ? sheets : null;
}

function worksheetSources(bytes: Uint8Array, entries: ZipEntry[], sheets: WorkbookSheet[]): WorksheetSource[] | null {
  const relationships = entries.find(({ name }) => name === "xl/_rels/workbook.xml.rels");
  if (!relationships) return null;
  const xml = new TextDecoder("utf-8", { fatal: true }).decode(entryBytes(bytes, relationships));
  const targets = new Map<string, string>();
  for (const [, relationshipText] of xml.matchAll(/<Relationship\b([^>]*)\/?\s*>/gi)) {
    const attributes = xmlAttributes(relationshipText ?? "");
    const id = attributes.get("Id");
    const target = attributes.get("Target");
    if (id && target) targets.set(id, target);
  }

  const sources: WorksheetSource[] = [];
  for (const sheet of sheets) {
    const target = targets.get(sheet.rId);
    if (!target || target.includes("\\") || target.split("/").includes("..")) return null;
    const entryName = target.startsWith("/")
      ? target.slice(1)
      : target.startsWith("xl/") ? target : `xl/${target}`;
    if (!/^xl\/worksheets\/sheet\d+[.]xml$/i.test(entryName)) return null;
    const entry = entries.find(({ name }) => name === entryName);
    if (!entry) return null;
    sources.push({ sheet, entry });
  }
  return sources;
}

function feedXml(bytes: Uint8Array, parser: SaxesParser, shouldStop: () => boolean = () => false): boolean {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let parseError: Error | null = null;
  let stopped = false;
  parser.on("error", (error) => { parseError ??= error; });
  parser.on("doctype", () => { parseError ??= new Error("DOCTYPE não permitido em XLSX."); });

  for (let offset = 0; offset < bytes.byteLength; offset += XML_CHUNK_BYTES) {
    parser.write(decoder.decode(bytes.subarray(offset, offset + XML_CHUNK_BYTES), { stream: true }));
    if (parseError) throw parseError;
    if (shouldStop()) {
      stopped = true;
      break;
    }
  }
  if (!stopped) {
    parser.write(decoder.decode());
    parser.close();
    if (parseError) throw parseError;
  }
  return stopped;
}

function sharedStringTable(bytes: Uint8Array, entries: ZipEntry[]): string[] {
  const entry = entries.find(({ name }) => name === "xl/sharedStrings.xml");
  if (!entry) return [];
  const values: string[] = [];
  const parser = new SaxesParser({ xmlns: false });
  let insideString = false;
  let insidePhonetic = false;
  let captureText = false;
  let current = "";
  parser.on("opentag", (tag) => {
    if (tag.name === "si") {
      insideString = true;
      current = "";
    } else if (tag.name === "rPh") {
      insidePhonetic = true;
    } else if (tag.name === "t" && insideString && !insidePhonetic) {
      captureText = true;
    }
  });
  parser.on("text", (text) => { if (captureText) current += text; });
  parser.on("cdata", (text) => { if (captureText) current += text; });
  parser.on("closetag", (tag) => {
    if (tag.name === "t") captureText = false;
    else if (tag.name === "rPh") insidePhonetic = false;
    else if (tag.name === "si") {
      values.push(current);
      insideString = false;
    }
  });
  feedXml(entryBytes(bytes, entry), parser);
  return values;
}

function columnNumber(cellReference: string): number | null {
  const letters = /^[A-Z]+/i.exec(cellReference)?.[0];
  if (!letters) return null;
  let column = 0;
  for (const letter of letters.toUpperCase()) column = column * 26 + letter.charCodeAt(0) - 64;
  return Number.isSafeInteger(column) && column > 0 ? column : null;
}

function resolveCellValue(type: string, text: string, strings: string[]): unknown {
  if (type === "s") {
    const index = Number(text);
    if (!Number.isSafeInteger(index) || index < 0 || index >= strings.length) throw new Error("Índice de texto compartilhado inválido.");
    return strings[index];
  }
  if (type === "inlineStr" || type === "str") return text;
  if (type === "e") return { error: text };
  if (type === "b") return text === "1";
  if (text === "") return "";
  const numeric = Number(text);
  return Number.isFinite(numeric) ? numeric : { invalidValue: true };
}

function parseWorksheetXml(
  bytes: Uint8Array,
  entry: ZipEntry,
  strings: string[],
  onRow: (row: ParsedWorksheetRow) => boolean | void,
): { rowCount: number; cellCount: number; stopped: boolean } {
  const parser = new SaxesParser({ xmlns: false });
  let currentRow: ParsedWorksheetRow | null = null;
  let currentCell: { column: number; type: string; text: string; formulaText: string; formula: boolean; capture: "value" | "formula" | null } | null = null;
  let lastRowNumber = 0;
  let rowCount = 0;
  let cellCount = 0;
  let stopRequested = false;

  parser.on("opentag", (tag) => {
    const attributes = tag.attributes;
    if (tag.name === "row") {
      const rowNumber = Number(attributes.r ?? lastRowNumber + 1);
      if (!Number.isSafeInteger(rowNumber) || rowNumber < 1) throw new Error("Número de linha XLSX inválido.");
      lastRowNumber = rowNumber;
      currentRow = {
        number: rowNumber,
        hidden: attributes.hidden === "1" || attributes.hidden?.toLowerCase() === "true",
        cells: new Map(),
      };
    } else if (tag.name === "c" && currentRow) {
      const column = columnNumber(attributes.r ?? "");
      if (!column) throw new Error("Referência de célula XLSX inválida.");
      currentCell = { column, type: attributes.t ?? "n", text: "", formulaText: "", formula: false, capture: null };
    } else if (tag.name === "f" && currentCell) {
      currentCell.formula = true;
      currentCell.capture = "formula";
    } else if (tag.name === "v" && currentCell) {
      currentCell.capture = "value";
    } else if (tag.name === "t" && currentCell?.type === "inlineStr") {
      currentCell.capture = "value";
    }
  });
  parser.on("text", (text) => {
    if (currentCell?.capture === "value") currentCell.text += text;
    else if (currentCell?.capture === "formula") currentCell.formulaText += text;
  });
  parser.on("cdata", (text) => {
    if (currentCell?.capture === "value") currentCell.text += text;
    else if (currentCell?.capture === "formula") currentCell.formulaText += text;
  });
  parser.on("closetag", (tag) => {
    if (tag.name === "v" || tag.name === "t" || tag.name === "f") {
      if (currentCell) currentCell.capture = null;
    } else if (tag.name === "c" && currentRow && currentCell) {
      const resolvedValue = resolveCellValue(currentCell.type, currentCell.text, strings);
      const formulaCode = currentCell.formula ? caixaCompositionCodeFromFormula(currentCell.formulaText) : null;
      currentRow.cells.set(currentCell.column, {
        value: formulaCode !== null && (resolvedValue === 0 || String(resolvedValue) === formulaCode)
          ? formulaCode
          : resolvedValue,
        hasFormula: currentCell.formula,
        formulaText: currentCell.formulaText,
      });
      cellCount += 1;
      currentCell = null;
    } else if (tag.name === "row" && currentRow) {
      rowCount += 1;
      if (onRow(currentRow) === false) stopRequested = true;
      currentRow = null;
    }
  });

  const stopped = feedXml(entryBytes(bytes, entry), parser, () => stopRequested);
  return { rowCount, cellCount, stopped };
}

function rowHeaderValues(row: ParsedWorksheetRow): string[] {
  const width = Math.min(MAX_WORKSHEET_COLUMNS, Math.max(0, ...row.cells.keys()));
  return Array.from({ length: width }, (_, index) => {
    const value = row.cells.get(index + 1)?.value;
    return typeof value === "string" ? value : "";
  });
}

function findHeader(row: ParsedWorksheetRow, regionCode?: string, previousRow?: ParsedWorksheetRow): WorksheetHeader | null {
  const values = rowHeaderValues(row);
  const standardColumns = matchReferenceCsvHeaders(values);
  let columns = standardColumns ?? matchReferenceCsvHeaders(values, regionCode);
  let groupedRegionalPrice = false;
  if (!columns && regionCode && previousRow) {
    const region = regionCode.trim().toLocaleUpperCase("pt-BR");
    const priorValues = rowHeaderValues(previousRow);
    const groupedValues = values.map((value, index) => {
      const normalizedValue = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleUpperCase("pt-BR");
      const priorRegion = priorValues[index]?.trim().toLocaleUpperCase("pt-BR");
      if (normalizedValue === "CUSTO (R$)" && priorRegion === region) {
        groupedRegionalPrice = true;
        return region;
      }
      return value;
    });
    if (groupedRegionalPrice) columns = matchReferenceCsvHeaders(groupedValues, region);
  }
  return columns ? {
    row: row.number,
    columns,
    regionalPrice: standardColumns === null && regionCode !== undefined,
  } : null;
}

function rowFieldText(row: ParsedWorksheetRow, column: number): string {
  const value = row.cells.get(column + 1)?.value;
  return value === null || value === undefined ? "" : typeof value === "string" || typeof value === "number" ? String(value) : "";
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

function csvCell(value: string): string {
  if (/[;"\r\n]/.test(value)) return '"' + value.replaceAll('"', '""') + '"';
  return value;
}

function isUnpricedOfficialValue(value: unknown): boolean {
  if (value === null || value === undefined || value === 0) return true;
  if (typeof value !== "string") return false;
  return ["", "0", "0,0", "0,00", "0.0", "0.00", "-", "—"].includes(value.trim());
}

function caixaCompositionCodeFromFormula(formula: string): string | null {
  const match = /^HYPERLINK\("#"&CELL\("address",OFFSET\(Analítico!\$B\$1,MATCH\((\d{1,80}),Analítico!\$B:\$B,0\)-1,3\)\),(\d{1,80})\)$/u.exec(formula);
  return match !== null && match[1] === match[2] ? match[1]! : null;
}

function isCaixaCompositionCodeFormula(cell: ParsedCell): boolean {
  const code = caixaCompositionCodeFromFormula(cell.formulaText);
  return code !== null && String(cell.value) === code;
}

function unsafeRowCode(row: ParsedWorksheetRow, columns: Map<ReferenceCsvField, number>): "formula_cell" | "unsafe_workbook" | null {
  const relevantColumns = new Map(Array.from(columns, ([field, column]) => [column + 1, field]));
  for (const [column, cell] of row.cells) {
    const field = relevantColumns.get(column);
    if (!field) continue;
    if (cell.hasFormula && !(field === "code" && isCaixaCompositionCodeFormula(cell))) return "formula_cell";
    if (cell.value && typeof cell.value === "object") return "unsafe_workbook";
  }
  return null;
}

function safeErrorMessage(code: "formula_cell" | "unsafe_workbook"): string {
  return code === "formula_cell"
    ? "Fórmula não reconhecida em campo importado; informe valores sem fórmula."
    : "A planilha contém tipos de célula não suportados.";
}

function candidateHeader(
  bytes: Uint8Array,
  source: WorksheetSource,
  strings: string[],
  regionCode?: string,
): WorksheetHeader | null {
  if (source.sheet.state === "hidden" || source.sheet.state === "veryHidden") return null;
  let header: WorksheetHeader | null = null;
  let previousRow: ParsedWorksheetRow | undefined;
  parseWorksheetXml(bytes, source.entry, strings, (row) => {
    if (header) return false;
    if (row.number > 40) return false;
    if (!row.hidden) header = findHeader(row, regionCode, previousRow);
    previousRow = row;
    return header === null;
  });
  return header;
}

async function parseXlsx(bytes: Uint8Array, selectedWorksheet?: string, regionCode?: string): Promise<ReferenceFilePreview> {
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
    const sheets = workbookSheetMetadata(bytes, directory.entries);
    if (!sheets || sheets.length > MAX_WORKSHEET_COUNT) return issue("unsafe_workbook", "As planilhas do XLSX não puderam ser verificadas.");
    const sources = worksheetSources(bytes, directory.entries, sheets);
    if (!sources) return issue("unsafe_workbook", "As relações internas das planilhas não puderam ser verificadas.");
    const strings = sharedStringTable(bytes, directory.entries);
    const candidates: Array<{ name: string; source: WorksheetSource; header: WorksheetHeader }> = [];
    for (const source of sources) {
      const header = candidateHeader(bytes, source, strings, regionCode);
      if (header) candidates.push({ name: source.sheet.name, source, header });
    }

    if (selectedWorksheet === undefined && candidates.length > 1) {
      return {
        items: [],
        errors: [{ row: 1, code: "ambiguous_worksheet", message: "Selecione a planilha que contém os preços desejados." }],
        worksheetNames: candidates.map(({ name }) => name),
      };
    }
    const selected = selectedWorksheet === undefined
      ? candidates[0]
      : candidates.find(({ name }) => name === selectedWorksheet);
    if (!selected) {
      return {
        items: [],
        errors: [{ row: 1, code: "missing_worksheet", message: "Não encontrei uma planilha visível com os quatro cabeçalhos exigidos." }],
        worksheetNames: candidates.map(({ name }) => name),
      };
    }

    const lines = ["código;descrição;unidade;preço unitário"];
    let unpricedRowCount = 0;
    let selectedCellCount = 0;
    let fatal: ReferenceFilePreview | null = null;
    parseWorksheetXml(bytes, selected.source.entry, strings, (row) => {
      if (row.number > MAX_WORKSHEET_ROWS || Math.max(0, ...row.cells.keys()) > MAX_WORKSHEET_COLUMNS) {
        fatal = issue("unsafe_workbook", "A planilha selecionada excede os limites de 70.000 linhas ou 128 colunas.");
        return false;
      }
      selectedCellCount += row.cells.size;
      if (selectedCellCount > MAX_SELECTED_WORKSHEET_CELLS) {
        fatal = issue("unsafe_workbook", "A planilha selecionada excede 750.000 células preenchidas.");
        return false;
      }
      const unsafeCode = unsafeRowCode(row, selected.header.columns);
      if (unsafeCode) {
        fatal = issue(unsafeCode, safeErrorMessage(unsafeCode));
        return false;
      }
      if (row.number <= selected.header.row || row.hidden) return;

      const code = rowFieldText(row, selected.header.columns.get("code")!);
      const description = rowFieldText(row, selected.header.columns.get("description")!);
      const unit = rowFieldText(row, selected.header.columns.get("unit")!);
      const priceValue = row.cells.get(selected.header.columns.get("price")! + 1)?.value;
      if (selected.header.regionalPrice && isUnpricedOfficialValue(priceValue)) {
        if (code.trim() && description.trim() && unit.trim()) unpricedRowCount += 1;
        return;
      }
      const outputLine = [code, description, unit, excelPriceText(priceValue)].map(csvCell).join(";");
      lines.push(outputLine);
      if (lines.length > MAX_REFERENCE_ROWS + 1) {
        fatal = issue("too_many_rows", "O arquivo aceita até 10.000 itens com preço válido.");
        return false;
      }
    });
    if (fatal) return fatal;

    const parsed = parseReferenceCsv(lines.join("\n"), MAX_REFERENCE_XLSX_BYTES);
    return {
      ...parsed,
      selectedWorksheet: selected.name,
      worksheetNames: candidates.map(({ name }) => name),
      unpricedRowCount: selected.header.regionalPrice ? unpricedRowCount : 0,
    };
  } catch {
    return issue("invalid_xlsx", "O XLSX está corrompido ou usa um formato não suportado.");
  }
}

/** Parses only user-provided CSV or XLSX bytes; it never downloads SINAPI or CUB data. */
export async function parseReferenceFile(
  filename: string,
  bytes: Uint8Array,
  selectedWorksheet?: string,
  regionCode?: string,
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
  if (/\.xlsx$/i.test(filename)) return parseXlsx(bytes, selectedWorksheet, regionCode);
  return issue("unsupported_file", "Envie um arquivo CSV ou XLSX.");
}
