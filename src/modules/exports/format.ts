export function spreadsheetText(value: string): string {
  return /^[\u0000-\u0020]*[=+\-@]/.test(value) ? `'${value}` : value;
}

function csvCell(value: unknown, numeric: boolean): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  const safe = typeof value === "string" && !numeric ? spreadsheetText(text) : text;
  return /[;"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** UTF-8 CSV for spreadsheet software; numeric strings remain exact, text cannot inject formulas. */
export function rowsToCsv(
  columns: readonly string[],
  rows: readonly Record<string, unknown>[],
  numericColumns: ReadonlySet<string> = new Set(),
): string {
  const lines = [columns.map((column) => csvCell(column, false)).join(";")];
  for (const row of rows) {
    lines.push(columns.map((column) => csvCell(row[column], numericColumns.has(column))).join(";"));
  }
  return `\uFEFF${lines.join("\r\n")}`;
}
