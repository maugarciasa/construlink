/** Texto livre para o filtro `or` do PostgREST: `%`, `_` e `\` literais no ilike; aspas protegem vírgula e parênteses. */
export function ilikeTerm(q: string) {
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return `"${pattern.replace(/[\\"]/g, "\\$&")}"`;
}
