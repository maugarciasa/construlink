import { parseBRL } from "../../lib/money";

export const MAX_REFERENCE_CSV_BYTES = 4 * 1024 * 1024;
export const MAX_REFERENCE_ROWS = 10_000;
const MAX_FIELD_LENGTH = 500;

export type ReferenceRowIssue = {
  row: number;
  code: "malformed_csv" | "file_too_large" | "too_many_rows" | "empty_dataset"
    | "missing_header" | "duplicate_header" | "wrong_column_count" | "invalid_code"
    | "formula_like_text" | "invalid_description" | "invalid_unit" | "invalid_price"
    | "duplicate_code" | "unsupported_file" | "invalid_csv" | "invalid_xlsx" | "external_link"
    | "formula_cell" | "ambiguous_worksheet" | "missing_worksheet" | "unsafe_workbook";
  message: string;
};

export type ReferenceCsvItem = {
  code: string;
  description: string;
  unit: string;
  unitPriceCents: string;
};

export type ReferenceCsvPreview = {
  items: ReferenceCsvItem[];
  errors: ReferenceRowIssue[];
};

type CsvRecord = { cells: string[]; row: number };
export type ReferenceCsvField = "code" | "description" | "unit" | "price";

function delimiterFor(header: string): "," | ";" {
  let commas = 0;
  let semicolons = 0;
  let quoted = false;
  for (let index = 0; index < header.length; index += 1) {
    const character = header[index];
    if (character === '"' && header[index + 1] === '"' && quoted) index += 1;
    else if (character === '"') quoted = !quoted;
    else if (!quoted && character === ",") commas += 1;
    else if (!quoted && character === ";") semicolons += 1;
  }
  return semicolons > commas ? ";" : ",";
}

function csvRecords(input: string, delimiter: "," | ";"): { records: CsvRecord[]; malformedRow: number | null } {
  const records: CsvRecord[] = [];
  let cells: string[] = [];
  let field = "";
  let line = 1;
  let recordLine = 1;
  let quoted = false;
  let closedQuote = false;
  let malformedRow: number | null = null;

  const finishField = () => {
    cells.push(field);
    field = "";
    closedQuote = false;
  };
  const finishRecord = () => {
    finishField();
    if (cells.some((cell) => cell.trim() !== "")) records.push({ cells, row: recordLine });
    cells = [];
    recordLine = line + 1;
  };

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
        closedQuote = true;
      } else {
        field += character;
        if (character === "\n") line += 1;
      }
      continue;
    }
    if (closedQuote && character !== delimiter && character !== "\r" && character !== "\n") {
      malformedRow ??= line;
      field += character;
      closedQuote = false;
      continue;
    }
    if (character === '"') {
      if (field.length !== 0) malformedRow ??= line;
      quoted = true;
    } else if (character === delimiter) {
      finishField();
    } else if (character === "\r" || character === "\n") {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      finishRecord();
      line += 1;
    } else {
      field += character;
    }
  }
  if (quoted) malformedRow ??= recordLine;
  if (field.length > 0 || cells.length > 0) finishRecord();
  return { records, malformedRow };
}

function normalizeHeader(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]/g, "");
}

const HEADER_ALIASES = {
  code: new Set(["code", "codigo", "cod", "codigocomposicao", "codigodacomposicao", "codigodoinsumo"]),
  description: new Set(["description", "descricao", "descricaocomposicao", "descricaodacomposicao", "descricaodoinsumo"]),
  unit: new Set(["unit", "unidade", "un", "unid"]),
  price: new Set(["unitprice", "precounitario", "precounitarior", "precounitariocomdesoneracao", "precounitariosemdesoneracao", "custounitario", "custototal", "custototalr"]),
} as const;

export function matchReferenceCsvHeaders(headers: string[], regionCode?: string): Map<ReferenceCsvField, number> | null {
  const headerMap = new Map<ReferenceCsvField, number>();
  let duplicate = false;
  headers.forEach((raw, index) => {
    const header = normalizeHeader(raw);
    for (const key of Object.keys(HEADER_ALIASES) as ReferenceCsvField[]) {
      if (!HEADER_ALIASES[key].has(header)) continue;
      if (headerMap.has(key)) duplicate = true;
      else headerMap.set(key, index);
    }
  });
  const region = regionCode?.trim().toLocaleUpperCase("pt-BR");
  if (!duplicate && headerMap.size === 3 && /^[A-Z]{2}$/.test(region ?? "")) {
    const normalizedRegion = normalizeHeader(region ?? "");
    const regionalPriceColumns = headers
      .map((header, index) => normalizeHeader(header) === normalizedRegion ? index : -1)
      .filter((index) => index >= 0);
    if (regionalPriceColumns.length === 1) headerMap.set("price", regionalPriceColumns[0]!);
  }
  return duplicate || headerMap.size !== 4 ? null : headerMap;
}

function isFormulaLike(value: string): boolean {
  return /^[\s\u0000-\u001f]*[=+@-]/.test(value);
}

function addIssue(errors: ReferenceRowIssue[], issue: ReferenceRowIssue) {
  if (errors.length < 100) errors.push(issue);
}

/** Parses a narrow CSV template from a user-selected file; performs no network access. */
export function parseReferenceCsv(input: string, maxBytes = MAX_REFERENCE_CSV_BYTES): ReferenceCsvPreview {
  const byteLength = new TextEncoder().encode(input).byteLength;
  if (byteLength > maxBytes) {
    return { items: [], errors: [{
      row: 1,
      code: "file_too_large",
      message: maxBytes === MAX_REFERENCE_CSV_BYTES
        ? "O CSV excede o limite de 4 MiB."
        : "O conteúdo interpretado excede o limite permitido.",
    }] };
  }

  const normalized = input.replace(/^\uFEFF/, "");
  const firstLineEnd = normalized.search(/[\r\n]/);
  const headerText = firstLineEnd === -1 ? normalized : normalized.slice(0, firstLineEnd);
  const { records, malformedRow } = csvRecords(normalized, delimiterFor(headerText));
  if (malformedRow !== null) {
    return { items: [], errors: [{ row: malformedRow, code: "malformed_csv", message: "O CSV contém aspas fora do formato esperado." }] };
  }
  if (records.length === 0) {
    return { items: [], errors: [{ row: 1, code: "missing_header", message: "Inclua uma linha de cabeçalho no CSV." }] };
  }
  if (records.length - 1 > MAX_REFERENCE_ROWS) {
    return { items: [], errors: [{ row: MAX_REFERENCE_ROWS + 2, code: "too_many_rows", message: "O arquivo aceita até 10.000 itens." }] };
  }

  const headerMap = matchReferenceCsvHeaders(records[0].cells);
  if (!headerMap) {
    return { items: [], errors: [{ row: records[0].row, code: "missing_header", message: "Cabeçalho deve conter código, descrição, unidade e preço unitário." }] };
  }

  const items: ReferenceCsvItem[] = [];
  const errors: ReferenceRowIssue[] = [];
  const seenCodes = new Set<string>();
  for (const record of records.slice(1)) {
    if (record.cells.length !== records[0].cells.length) {
      addIssue(errors, { row: record.row, code: "wrong_column_count", message: "A linha tem quantidade de colunas diferente do cabeçalho." });
      continue;
    }
    const get = (key: ReferenceCsvField) => record.cells[headerMap.get(key) ?? -1]?.trim() ?? "";
    const code = get("code");
    const description = get("description");
    const unit = get("unit");
    const priceText = get("price");
    const errorsBeforeRow = errors.length;

    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/.test(code)) {
      addIssue(errors, { row: record.row, code: "invalid_code", message: "Código vazio ou fora do formato permitido." });
    }
    if ([code, description, unit].some(isFormulaLike)) {
      addIssue(errors, { row: record.row, code: "formula_like_text", message: "Texto com prefixo executável foi rejeitado." });
    }
    if (description.length < 1 || description.length > MAX_FIELD_LENGTH || /[\u0000-\u001f\u007f]/.test(description)) {
      addIssue(errors, { row: record.row, code: "invalid_description", message: "Descrição vazia, longa ou com caracteres de controle." });
    }
    if (unit.length < 1 || unit.length > 24 || !/^[\p{L}\p{N}²³./%_-]+$/u.test(unit)) {
      addIssue(errors, { row: record.row, code: "invalid_unit", message: "Unidade vazia ou fora do formato permitido." });
    }

    let unitPriceCents: bigint;
    try {
      unitPriceCents = parseBRL(priceText);
      if (unitPriceCents <= BigInt(0)) throw new RangeError("price must be positive");
    } catch {
      addIssue(errors, { row: record.row, code: "invalid_price", message: "Preço deve ser positivo e ter até duas casas no formato brasileiro." });
      unitPriceCents = BigInt(0);
    }

    const normalizedCode = code.toLocaleUpperCase("pt-BR");
    if (normalizedCode && seenCodes.has(normalizedCode)) {
      addIssue(errors, { row: record.row, code: "duplicate_code", message: "Código repetido nesta versão." });
    }
    seenCodes.add(normalizedCode);
    if (errors.length === errorsBeforeRow) {
      items.push({ code, description, unit, unitPriceCents: unitPriceCents.toString() });
    }
  }

  if (records.length < 2) addIssue(errors, { row: 2, code: "empty_dataset", message: "O arquivo não contém itens para importar." });
  return { items: errors.length > 0 ? [] : items, errors };
}
