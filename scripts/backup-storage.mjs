/**
 * Arquivos do Storage que o dump de dados diz existir (tabela storage.objects), de todos os buckets.
 * É a lista que o backup compara com o que foi baixado.
 */
export function storageObjectsFromDump(sql) {
  const lines = sql.split("\n");
  const start = lines.findIndex((line) => line.startsWith('COPY "storage"."objects" ('));
  if (start < 0) throw new Error("O dump não traz a tabela storage.objects; não dá para conferir os arquivos.");
  const columns = [...lines[start].slice(lines[start].indexOf("(")).matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const objects = [];
  for (let i = start + 1; lines[i] !== "\\."; i += 1) {
    if (lines[i] === undefined) throw new Error("Dump cortado no meio de storage.objects.");
    const cells = lines[i].split("\t").map((cell) => (cell === "\\N" ? null : cell.replaceAll("\\\\", "\\")));
    const row = Object.fromEntries(columns.map((name, index) => [name, cells[index]]));
    if (row.is_delete_marker === "t") continue;
    const size = row.metadata ? JSON.parse(row.metadata).size : undefined;
    objects.push({ path: `${row.bucket_id}/${row.name}`, bytes: typeof size === "number" ? size : null });
  }
  return objects;
}

/** O que o banco lista e não veio, ou veio com outro tamanho. `copied`: caminho -> bytes. */
export function missingObjects(objects, copied) {
  return objects.filter(({ path, bytes }) => !copied.has(path) || (bytes !== null && copied.get(path) !== bytes)).map(({ path }) => path);
}
